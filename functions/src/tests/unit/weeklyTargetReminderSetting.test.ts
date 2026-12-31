/// <reference types="jest" />
import { handleUpdateWeeklyTargetReminder } from "../../functions/user.js";
import { db } from "../../lib/firebaseAdmin.js";

jest.mock("../../lib/firebaseAdmin.js", () => ({ db: { doc: jest.fn(), collection: jest.fn(), runTransaction: jest.fn() } }));

let documents: Record<string, any>;
beforeEach(() => {
  documents = { "users/u1": { weeklyTargetDays: 4 } };
  const tx = {
    get: async (path: string) => ({ exists: !!documents[path] }),
    update: (path: string, data: object) => Object.assign(documents[path], data),
  };
  (db.doc as jest.Mock).mockImplementation((path) => path);
  (db.runTransaction as jest.Mock).mockImplementation((callback) => callback(tx));
});

test.each([true, false])("saves %s without touching other fields", async (enabled) => {
  expect(await handleUpdateWeeklyTargetReminder("u1", { enabled })).toEqual({ enabled });
  expect(documents["users/u1"]).toMatchObject({ weeklyTargetReminderEnabled: enabled, weeklyTargetDays: 4 });
});

test("requires sign-in", async () => {
  await expect(handleUpdateWeeklyTargetReminder(undefined, { enabled: false })).rejects.toMatchObject({ code: "unauthenticated" });
});

test.each([undefined, {}, { enabled: "false" }])("rejects an invalid request: %o", async (input) => {
  await expect(handleUpdateWeeklyTargetReminder("u1", input)).rejects.toMatchObject({ code: "invalid-argument" });
});

test("rejects missing and deleting accounts", async () => {
  await expect(handleUpdateWeeklyTargetReminder("missing", { enabled: false })).rejects.toMatchObject({ code: "not-found" });
  documents["accountDeletions/u1"] = {};
  await expect(handleUpdateWeeklyTargetReminder("u1", { enabled: false })).rejects.toMatchObject({ code: "failed-precondition" });
  expect(documents["users/u1"].weeklyTargetReminderEnabled).toBeUndefined();
});
