/// <reference types="jest" />
import { Timestamp } from "firebase-admin/firestore";
import { db } from "../../lib/firebaseAdmin.js";
import { notifyYearRecap } from "../../scripts/send-year-recap.js";
import { sendPushNotificationToUser } from "../../services/notificationService.js";

// These tests must never target production.
if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.GCLOUD_PROJECT?.startsWith("demo-")) {
  throw new Error("Year recap notification tests require a demo project and Firestore emulator.");
}

jest.mock("../../services/notificationService.js", () => ({ sendPushNotificationToUser: jest.fn() }));

const push = jest.mocked(sendPushNotificationToUser);
const uid = "recap-notify-user";
const userRef = db.doc(`users/${uid}`);
const weekRef = db.doc(`userWeekAggregates/${uid}_2026-12-28`);
const workoutRef = db.doc("workouts/recap-notify-workout");
/** Noon in New York, after the last week closed. */
const now = new Date("2027-01-06T17:00:00Z");
const delivered = { status: "sent" as const, completedTokens: ["t"], retryable: false, successCount: 1, failureCount: 0 };
const failed = { ...delivered, status: "failed" as const, completedTokens: [], retryable: true, successCount: 0, failureCount: 1 };

const clean = async () => { await Promise.all([userRef.delete(), weekRef.delete(), workoutRef.delete()]); };

beforeEach(async () => {
  await clean();
  push.mockReset().mockResolvedValue(delivered);
  await userRef.set({ uid, homeTimezone: "America/New_York" });
  await weekRef.set({
    uid, weekId: "2026-12-28", isOfficialWeek: true, isDeloadWeek: false, metTargetThisWeek: true, weeklyTargetDays: 1,
    finalizedAt: Timestamp.fromDate(new Date("2027-01-04T09:00:00Z")),
  });
  await workoutRef.set({
    uid, completedAt: Timestamp.fromDate(new Date("2026-12-29T18:00:00Z")), localDateKey: "2026-12-29",
    status: "completed", duration: 3600, exercises: [],
  });
});
afterAll(async () => { await clean(); await db.terminate(); });

test("a preview sends nothing and leaves the user unmarked", async () => {
  expect(await notifyYearRecap(uid, { send: false, now })).toBe("would_send");
  expect(push).not.toHaveBeenCalled();
  expect((await userRef.get()).get("yearRecapNotifiedYear")).toBeUndefined();
});

test("sends the user's own number once, even when run again", async () => {
  expect(await notifyYearRecap(uid, { send: true, now })).toBe("sent");
  expect(await notifyYearRecap(uid, { send: true, now })).toBe("already_sent");
  expect(push).toHaveBeenCalledTimes(1);
  expect(push).toHaveBeenCalledWith(expect.objectContaining({
    recipientUid: uid, type: "year_recap", title: "Your 2026 is ready",
    body: "1 day built. See what you did with your year.",
  }));
});

test("two runs at the same time still send once", async () => {
  await Promise.all([notifyYearRecap(uid, { send: true, now }), notifyYearRecap(uid, { send: true, now })]);
  expect(push).toHaveBeenCalledTimes(1);
});

test("tries again on the next run when no device received it", async () => {
  push.mockResolvedValueOnce(failed);
  expect(await notifyYearRecap(uid, { send: true, now })).toBe("failed");
  expect(await notifyYearRecap(uid, { send: true, now })).toBe("sent");
});

test.each([
  ["8:59 AM", "2027-01-06T13:59:00Z", "outside_hours"],
  ["9:00 AM", "2027-01-06T14:00:00Z", "sent"],
  ["7:59 PM", "2027-01-07T00:59:00Z", "sent"],
  ["8:00 PM", "2027-01-07T01:00:00Z", "outside_hours"],
])("at %s home time the result is right", async (_time, iso, outcome) => {
  expect(await notifyYearRecap(uid, { send: true, now: new Date(iso) })).toBe(outcome);
});

test("skips someone whose recap isn't ready or who has no workouts", async () => {
  await weekRef.update({ finalizedAt: null });
  expect(await notifyYearRecap(uid, { send: true, now })).toBe("no_recap");
  await weekRef.update({ finalizedAt: Timestamp.now() });
  await workoutRef.delete();
  expect(await notifyYearRecap(uid, { send: true, now })).toBe("no_recap");
  expect(push).not.toHaveBeenCalled();
});
