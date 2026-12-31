/// <reference types="jest" />
import { Timestamp } from "firebase-admin/firestore";
import { db } from "../../lib/firebaseAdmin.js";
import { sendDueWeeklyTargetReminders } from "../../scheduled/sendWeeklyTargetReminders.js";
import { sendPushNotificationToUser } from "../../services/notificationService.js";

jest.mock("../../lib/firebaseAdmin.js", () => ({
  db: { doc: jest.fn(), collection: jest.fn(), runTransaction: jest.fn() },
}));
jest.mock("firebase-functions/v2/scheduler", () => ({ onSchedule: jest.fn() }));
jest.mock("firebase-functions", () => ({ logger: { info: jest.fn(), error: jest.fn() } }));
jest.mock("../../services/notificationService.js", () => ({ sendPushNotificationToUser: jest.fn() }));

const timestamp = (iso: string) => Timestamp.fromDate(new Date(iso));
const send = sendPushNotificationToUser as jest.Mock;
const WEEK = "2026-12-07";
// Monday 4 AM in New York (EST), so the reminder is due Saturday at 10 AM: 15:00 UTC.
const newYorkReset = timestamp("2026-12-14T09:00:00Z");
const saturday = timestamp("2026-12-12T15:00:00Z");

let documents: Record<string, any>;

/** A query over `documents` that supports only what the reminder job uses. */
const fakeQuery = (collection: string, filters: ((data: any) => boolean)[] = [], after?: string, size = Infinity): any => ({
  doc: (id: string) => `${collection}/${id}`,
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

/** Adds a user who needs one more day for a 4-day target, unless `week` says otherwise. */
const addUser = (uid: string, week: object = {}, homeTimezone = "America/New_York") => {
  documents[`users/${uid}`] = { homeTimezone };
  documents[`userWeekAggregates/${uid}_${WEEK}`] = {
    uid, weekId: WEEK, finalizedAt: null, weekEndAt: newYorkReset,
    isOfficialWeek: true, isDeloadWeek: false, weeklyTargetDays: 4, activeDaysThisWeek: 3, ...week,
  };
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

// Each list says how many more days the reminder mentions after 0, 1, 2... days trained. null means no reminder.
test.each([
  [2, [2, 1, null, null, null, null]],
  [3, [null, 2, 1, null, null, null]],
  [4, [null, null, 2, 1, null, null]],
  [5, [null, null, null, 2, 1, null]],
  [6, [null, null, null, null, 2, null]],
  [7, [null, null, null, null, null, null]],
])("reminds a %i-day target only when it is within reach", async (weeklyTargetDays, daysNeeded) => {
  for (const [activeDaysThisWeek, needed] of daysNeeded.entries()) {
    send.mockClear();
    addUser("u1", { weeklyTargetDays, activeDaysThisWeek });
    await sendDueWeeklyTargetReminders(saturday);
    const body = send.mock.calls[0]?.[0].body;
    if (needed === null) expect(body).toBeUndefined();
    else expect(body).toMatch(new RegExp(`^${needed === 1 ? "One more day hits" : "Two more days hit"} your ${weeklyTargetDays}-day target\\.`));
  }
});

test.each([
  ["just before 10 AM", "2026-12-12T14:59:00Z", false],
  ["at 10 AM", "2026-12-12T15:00:00Z", true],
  ["later that hour, if a run was missed", "2026-12-12T15:45:00Z", true],
  ["after the hour has passed", "2026-12-12T16:00:00Z", false],
])("checks users %s on Saturday", async (_, now, due) => {
  addUser("u1");
  await sendDueWeeklyTargetReminders(timestamp(now));
  expect(remindedUids()).toEqual(due ? ["u1"] : []);
});

test("reminds each user at 10 AM in their own home timezone", async () => {
  addUser("newYork");
  addUser("kathmandu", { weekEndAt: timestamp("2026-12-13T22:15:00Z") }, "Asia/Kathmandu");
  // Kathmandu is UTC+5:45, so Saturday at 10 AM is 4:15 UTC.
  await sendDueWeeklyTargetReminders(timestamp("2026-12-12T04:15:00Z"));
  expect(remindedUids()).toEqual(["kathmandu"]);
});

test("sends one reminder per week that opens Home", async () => {
  addUser("u1");
  await sendDueWeeklyTargetReminders(saturday);
  await sendDueWeeklyTargetReminders(timestamp("2026-12-12T15:15:00Z"));
  expect(send).toHaveBeenCalledTimes(1);
  expect(send).toHaveBeenCalledWith(expect.objectContaining({
    type: "weekly_target_reminder", data: { weekId: WEEK, screen: "home" },
  }));
});

test("reminds again the next week", async () => {
  addUser("u1");
  documents["users/u1"].lastTargetReminderWeekId = "2026-11-30";
  await sendDueWeeklyTargetReminders(saturday);
  expect(remindedUids()).toEqual(["u1"]);
});

test("skips deload weeks, practice weeks and users who already trained today", async () => {
  addUser("deload", { isDeloadWeek: true });
  addUser("practice", { isOfficialWeek: false });
  addUser("trainedToday");
  addUser("trainedYesterday");
  documents[`userWeekDays/trainedToday_${WEEK}/days/2026-12-12`] = {};
  documents[`userWeekDays/trainedYesterday_${WEEK}/days/2026-12-11`] = {};
  await sendDueWeeklyTargetReminders(saturday);
  expect(remindedUids()).toEqual(["trainedYesterday"]);
});

test("skips users who turned the reminder off, and deleting or missing accounts", async () => {
  for (const uid of ["off", "on", "neverChose", "deleting", "missing"]) addUser(uid);
  documents["users/off"].weeklyTargetReminderEnabled = false;
  documents["users/on"].weeklyTargetReminderEnabled = true;
  documents["accountDeletions/deleting"] = {};
  delete documents["users/missing"];
  await sendDueWeeklyTargetReminders(saturday);
  expect(remindedUids().sort()).toEqual(["neverChose", "on"]);
});

test("one failure does not stop other users' reminders", async () => {
  addUser("u1");
  addUser("u2");
  send.mockRejectedValueOnce(new Error("Unavailable"));
  await sendDueWeeklyTargetReminders(saturday);
  expect(remindedUids()).toEqual(["u1", "u2"]);
});
