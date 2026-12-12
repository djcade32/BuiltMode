/// <reference types="jest" />
import { Timestamp } from "firebase-admin/firestore";
import { db } from "../../lib/firebaseAdmin.js";
import { sendDueWeeklyPlanReminders, sendWeeklyPlanReminder } from "../../scheduled/sendWeeklyPlanReminders.js";
import { sendPushNotificationToUser } from "../../services/notificationService.js";

jest.mock("../../lib/firebaseAdmin.js", () => ({
  db: { doc: jest.fn(), collection: jest.fn(), runTransaction: jest.fn() },
}));
jest.mock("firebase-functions/v2/scheduler", () => ({ onSchedule: jest.fn() }));
jest.mock("firebase-functions", () => ({ logger: { info: jest.fn(), error: jest.fn() } }));
jest.mock("../../services/notificationService.js", () => ({ sendPushNotificationToUser: jest.fn() }));

const timestamp = (iso: string) => Timestamp.fromDate(new Date(iso));
const send = sendPushNotificationToUser as jest.Mock;
// Monday 4 AM in New York (EST), so the reminder is due Sunday at 6 PM: 23:00 UTC.
const newYorkReset = timestamp("2026-12-14T09:00:00Z");

let documents: Record<string, any>;

/** A query over `documents` that supports only what the reminder job uses. */
const fakeQuery = (collection: string, filters: ((data: any) => boolean)[] = [], after?: string, size = Infinity): any => ({
  where: (field: string, op: string, value: any) => fakeQuery(collection, [...filters, (data) => {
    if (op === "==") return data[field] === value;
    const difference = data[field].toMillis() - value.toMillis();
    return op === ">" ? difference > 0 : difference <= 0;
  }], after, size),
  orderBy: () => fakeQuery(collection, filters, after, size),
  limit: (limit: number) => fakeQuery(collection, filters, after, limit),
  startAfter: (doc: { id: string }) => fakeQuery(collection, filters, doc.id, size),
  get: async () => {
    let ids = Object.keys(documents).filter((path) => path.startsWith(`${collection}/`))
      .filter((path) => filters.every((matches) => matches(documents[path])))
      .map((path) => path.slice(collection.length + 1)).sort();
    if (after) ids = ids.filter((id) => id > after);
    const docs = ids.slice(0, size).map((id) => ({ id, get: (field: string) => documents[`${collection}/${id}`][field] }));
    return { docs, size: docs.length };
  },
});

const addOfficialUser = (uid: string, homeTimezone: string, weekEndAt: Timestamp) => {
  documents[`users/${uid}`] = { homeTimezone, officialWeekStatus: "official", officialStartAt: timestamp("2026-01-05T09:00:00Z") };
  documents[`userWeekAggregates/${uid}_week`] = { uid, finalizedAt: null, weekEndAt };
};
const remindedUids = () => send.mock.calls.map(([input]) => input.recipientUid);

beforeEach(() => {
  documents = {};
  const tx = {
    get: async (path: string) => ({ exists: !!documents[path], data: () => documents[path] }),
    update: (path: string, data: object) => Object.assign(documents[path], data),
  };
  (db.doc as jest.Mock).mockImplementation((path) => path);
  (db.collection as jest.Mock).mockImplementation((name) => fakeQuery(name));
  (db.runTransaction as jest.Mock).mockImplementation((callback) => callback(tx));
  send.mockReset().mockResolvedValue({ status: "sent", successCount: 1 });
});

test.each([
  ["just before 6 PM", "2026-12-13T22:59:00Z", false],
  ["at 6 PM", "2026-12-13T23:00:00Z", true],
  ["later that hour, if a run was missed", "2026-12-13T23:45:00Z", true],
  ["after the hour has passed", "2026-12-14T00:00:00Z", false],
])("checks users %s on Sunday", async (_, now, due) => {
  addOfficialUser("u1", "America/New_York", newYorkReset);
  await sendDueWeeklyPlanReminders(timestamp(now));
  expect(remindedUids()).toEqual(due ? ["u1"] : []);
});

test("reminds each user at 6 PM in their own home timezone", async () => {
  addOfficialUser("newYork", "America/New_York", newYorkReset);
  addOfficialUser("kathmandu", "Asia/Kathmandu", timestamp("2026-12-13T22:15:00Z"));
  // Kathmandu is UTC+5:45, so Sunday at 6 PM is 12:15 UTC.
  await sendDueWeeklyPlanReminders(timestamp("2026-12-13T12:15:00Z"));
  expect(remindedUids()).toEqual(["kathmandu"]);
});

test("sends one reminder per week, then reminds again the next week", async () => {
  addOfficialUser("u1", "America/New_York", newYorkReset);
  await sendDueWeeklyPlanReminders(timestamp("2026-12-13T23:00:00Z"));
  await sendDueWeeklyPlanReminders(timestamp("2026-12-13T23:15:00Z"));
  expect(send).toHaveBeenCalledTimes(1);
  expect(send).toHaveBeenCalledWith(expect.objectContaining({
    type: "weekly_plan_reminder", data: { weekId: "2026-12-14", screen: "settings" },
  }));

  documents["userWeekAggregates/u1_week"].weekEndAt = timestamp("2026-12-21T09:00:00Z");
  await sendDueWeeklyPlanReminders(timestamp("2026-12-20T23:00:00Z"));
  expect(send).toHaveBeenCalledTimes(2);
});

test("reminds practice users once before their first official week", async () => {
  documents["users/new"] = { homeTimezone: "America/New_York", officialWeekStatus: "practice", officialStartAt: newYorkReset };
  documents["users/later"] = { ...documents["users/new"], officialStartAt: timestamp("2026-12-21T09:00:00Z") };
  // A practice workout creates a week aggregate, so this user matches both queries.
  documents["userWeekAggregates/new_week"] = { uid: "new", finalizedAt: null, weekEndAt: newYorkReset };
  await sendDueWeeklyPlanReminders(timestamp("2026-12-13T23:00:00Z"));
  expect(remindedUids()).toEqual(["new"]);
});

test("skips users who turned the reminder off, even if they match the query", async () => {
  addOfficialUser("off", "America/New_York", newYorkReset);
  addOfficialUser("on", "America/New_York", newYorkReset);
  addOfficialUser("neverChose", "America/New_York", newYorkReset);
  documents["users/off"].weeklyPlanReminderEnabled = false;
  documents["users/on"].weeklyPlanReminderEnabled = true;
  await sendDueWeeklyPlanReminders(timestamp("2026-12-13T23:00:00Z"));
  expect(remindedUids().sort()).toEqual(["neverChose", "on"]);
});

test("skips deleted and deleting accounts", async () => {
  documents["users/deleting"] = { homeTimezone: "America/New_York" };
  documents["accountDeletions/deleting"] = {};
  expect(await sendWeeklyPlanReminder("deleting", newYorkReset)).toBe("skipped");
  expect(await sendWeeklyPlanReminder("missing", newYorkReset)).toBe("skipped");
  expect(send).not.toHaveBeenCalled();
});

test("one failure does not stop other users' reminders", async () => {
  addOfficialUser("u1", "America/New_York", newYorkReset);
  addOfficialUser("u2", "America/New_York", newYorkReset);
  send.mockRejectedValueOnce(new Error("Unavailable"));
  await sendDueWeeklyPlanReminders(timestamp("2026-12-13T23:00:00Z"));
  expect(remindedUids()).toEqual(["u1", "u2"]);
});

test("reaches users beyond the first page", async () => {
  for (let index = 0; index < 101; index++) addOfficialUser(`u${index}`, "America/New_York", newYorkReset);
  await sendDueWeeklyPlanReminders(timestamp("2026-12-13T23:00:00Z"));
  expect(new Set(remindedUids()).size).toBe(101);
});
