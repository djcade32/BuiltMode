/// <reference types="jest" />
import { Timestamp } from "firebase-admin/firestore";
import { handleClearNotifications, handleMarkNotificationsSeen } from "../../functions/notifications.js";
import { db } from "../../lib/firebaseAdmin.js";

jest.mock("../../lib/firebaseAdmin.js", () => ({ db: { doc: jest.fn(), collection: jest.fn(), batch: jest.fn() } }));
jest.mock("firebase-functions/v2/https", () => {
  const actual = jest.requireActual("firebase-functions/v2/https");
  return { ...actual, onCall: (handler: unknown) => handler };
});

// A small in-memory stand-in for the Firestore calls these functions make.
let documents: Record<string, Record<string, any>>;
let batchSizes: number[];
const path = (uid: string, id: string) => `users/${uid}/notifications/${id}`;
const seed = (uid: string, id: string, createdAt: Timestamp, readAt: Timestamp | null = null) => {
  documents[path(uid, id)] = { createdAt, readAt };
};

function fakeCollection(collectionPath: string) {
  const query = (matches: (data: Record<string, any>) => boolean, max = Infinity): any => ({
    where: (field: string, operator: string, value: any) => query((data) => matches(data) && (
      operator === "==" ? data[field] === value : data[field].valueOf() < value.valueOf()), max),
    limit: (count: number) => query(matches, count),
    get: async () => {
      const docs = Object.entries(documents)
        .filter(([key, data]) => key.startsWith(`${collectionPath}/`) && matches(data))
        .slice(0, max)
        .map(([key, data]) => ({ ref: key, get: (field: string) => data[field] }));
      return { docs, size: docs.length };
    },
  });
  return query(() => true);
}

beforeEach(() => {
  documents = {};
  batchSizes = [];
  (db.collection as jest.Mock).mockImplementation(fakeCollection);
  (db.doc as jest.Mock).mockImplementation((key: string) => ({
    get: async () => ({ exists: !!documents[key] }),
    delete: async () => { delete documents[key]; },
  }));
  (db.batch as jest.Mock).mockImplementation(() => {
    const writes: (() => void)[] = [];
    return {
      update: (key: string, data: object) => writes.push(() => Object.assign(documents[key], data)),
      delete: (key: string) => writes.push(() => { delete documents[key]; }),
      commit: async () => {
        batchSizes.push(writes.length);
        writes.forEach((write) => write());
      },
    };
  });
});

const at = Timestamp.fromMillis;

test("marking seen leaves newer, already seen, and other users' notifications alone", async () => {
  const readAt = at(50);
  seed("alice", "old", at(1000));
  seed("alice", "newest", at(2000));
  seed("alice", "arrivedLater", at(2001));
  seed("alice", "alreadySeen", at(500), readAt);
  seed("bob", "bobs", at(1000));
  await handleMarkNotificationsSeen("alice", { throughMs: 2000 });
  expect(documents[path("alice", "old")].readAt).not.toBeNull();
  expect(documents[path("alice", "newest")].readAt).not.toBeNull();
  expect(documents[path("alice", "arrivedLater")].readAt).toBeNull();
  expect(documents[path("alice", "alreadySeen")].readAt).toBe(readAt);
  expect(documents[path("bob", "bobs")].readAt).toBeNull();
});

test("clearing one deletes only the caller's notification", async () => {
  seed("alice", "n1", at(1));
  seed("alice", "n2", at(1));
  seed("bob", "n1", at(1));
  await handleClearNotifications("alice", { notificationId: "n1" });
  expect(Object.keys(documents)).toEqual([path("alice", "n2"), path("bob", "n1")]);
});

test("clearing all includes the newest visible notification but keeps later arrivals", async () => {
  seed("alice", "newest", new Timestamp(2, 999_999)); // 2000.999999 ms, which the app sees as 2000.
  seed("alice", "arrivedLater", at(2001));
  seed("bob", "bobs", at(1));
  await handleClearNotifications("alice", { throughMs: 2000 });
  expect(Object.keys(documents)).toEqual([path("alice", "arrivedLater"), path("bob", "bobs")]);
});

test("long histories are written in batches Firestore accepts", async () => {
  for (let i = 0; i < 950; i++) seed("alice", `n${i}`, at(i));
  await handleMarkNotificationsSeen("alice", { throughMs: 1000 });
  expect(batchSizes).toEqual([400, 400, 150]);
  batchSizes = [];
  await handleClearNotifications("alice", { throughMs: 1000 });
  expect(batchSizes).toEqual([400, 400, 150]);
  expect(documents).toEqual({});
});

test.each([handleMarkNotificationsSeen, handleClearNotifications])("%p requires an active signed-in account", async (handler) => {
  await expect(handler(undefined, { throughMs: 1 })).rejects.toMatchObject({ code: "unauthenticated" });
  documents["accountDeletions/alice"] = {};
  await expect(handler("alice", { throughMs: 1 })).rejects.toMatchObject({ code: "failed-precondition" });
});

test.each([
  undefined, null, {}, { throughMs: -1 }, { throughMs: 1.5 }, { throughMs: Number.MAX_SAFE_INTEGER },
  { notificationId: "" }, { notificationId: "../../bob" }, { notificationId: "n1", throughMs: 1 },
  { throughMs: 1, uid: "bob" },
])("invalid clear payload is rejected: %p", async (data) => {
  await expect(handleClearNotifications("alice", data)).rejects.toMatchObject({ code: "invalid-argument" });
});

test.each([undefined, {}, { throughMs: "1" }, { notificationId: "n1" }])("invalid seen payload is rejected: %p", async (data) => {
  await expect(handleMarkNotificationsSeen("alice", data)).rejects.toMatchObject({ code: "invalid-argument" });
});
