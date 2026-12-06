/// <reference types="jest" />
import { db } from "../../lib/firebaseAdmin.js";
import { deliverMilestoneNotification } from "../../triggers/notifyMilestoneAchieved.js";
import { sendPushNotificationToUser } from "../../services/notificationService.js";
jest.mock("../../services/notificationService.js", () => ({ sendPushNotificationToUser: jest.fn() }));
if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.GCLOUD_PROJECT?.startsWith("demo-")) throw new Error("Emulator required");
const uid = "milestone-notification-test";
const id = `streak_${"a".repeat(64)}_4`;
const ref = () => db.doc(`users/${uid}/milestones/${id}`);
const delivery = () => db.doc(`users/${uid}/milestoneNotificationDelivery/${id}`);
const sent = { status: "sent" as const, completedTokens: ["token"], retryable: false, successCount: 1, failureCount: 0 };
beforeEach(async () => {
  await db.recursiveDelete(db.doc(`users/${uid}`));
  await db.doc(`accountDeletions/${uid}`).delete();
  await db.doc(`users/${uid}`).set({ uid });
  await ref().set({ id, type: "week_streak_milestone", threshold: 4, streakId: "first", weekId: "2026-11-30",
    achievedAt: Date.now(), expiresAt: Date.now() + 86400000, dismissedAt: null, sharedAt: null, feedItemId: null,
    earnedVia: "week_finalization" });
  jest.mocked(sendPushNotificationToUser).mockReset().mockResolvedValue(sent);
});
afterAll(async () => {
  await db.recursiveDelete(db.doc(`users/${uid}`));
  await db.doc(`accountDeletions/${uid}`).delete();
  await db.terminate();
});
test("one notification per recorded achievement, independently of feed sharing", async () => {
  await ref().update({ sharedAt: Date.now(), sharedVia: "automatic" });
  await deliverMilestoneNotification(uid, id);
  await deliverMilestoneNotification(uid, id);
  expect(sendPushNotificationToUser).toHaveBeenCalledTimes(1);
  expect(sendPushNotificationToUser).toHaveBeenCalledWith(expect.objectContaining({ recipientUid: uid, type: "milestone_achieved" }));
  expect((await delivery().get()).get("status")).toBe("complete");
});
test.each(["expired", "workout", "legacy", "deleted"])("skips %s achievements", async (kind) => {
  if (kind === "expired") await ref().update({ expiresAt: 1 });
  if (kind === "workout") await ref().update({ earnedVia: "workout" });
  if (kind === "legacy") await ref().update({ earnedVia: null });
  if (kind === "deleted") await db.doc(`accountDeletions/${uid}`).set({ uid });
  await deliverMilestoneNotification(uid, id);
  expect(sendPushNotificationToUser).not.toHaveBeenCalled();
});
test("retry excludes tokens already delivered to", async () => {
  jest.mocked(sendPushNotificationToUser).mockResolvedValueOnce({ ...sent, status: "partial", retryable: true, failureCount: 1 });
  await expect(deliverMilestoneNotification(uid, id)).rejects.toThrow("retryable");
  await deliverMilestoneNotification(uid, id);
  expect(sendPushNotificationToUser).toHaveBeenLastCalledWith(expect.objectContaining({ excludeTokens: ["token"] }));
});
test("an in-flight invocation cannot be sent concurrently", async () => {
  await delivery().set({ status: "sending", leaseUntil: Date.now() + 10000 });
  await expect(deliverMilestoneNotification(uid, id)).rejects.toThrow("in progress");
  expect(sendPushNotificationToUser).not.toHaveBeenCalled();
});
test("an expired delivery lease can be retried", async () => {
  await delivery().set({ status: "sending", leaseUntil: 1, completedTokens: ["old"] });
  await deliverMilestoneNotification(uid, id);
  expect(sendPushNotificationToUser).toHaveBeenCalledWith(expect.objectContaining({ excludeTokens: ["old"] }));
});
test("no enabled tokens is a terminal outcome", async () => {
  jest.mocked(sendPushNotificationToUser).mockResolvedValue({ ...sent, status: "skipped_no_tokens", completedTokens: [], successCount: 0 });
  await deliverMilestoneNotification(uid, id);
  await deliverMilestoneNotification(uid, id);
  expect(sendPushNotificationToUser).toHaveBeenCalledTimes(1);
});
test("a finalization Mode Score milestone is eligible", async () => {
  await db.doc(`users/${uid}/milestones/mode_score_90`).set({ id: "mode_score_90", type: "mode_score_milestone", threshold: 90, score: 90, scoreVersion: 2,
    weekId: "2026-11-30", achievedAt: Date.now(), expiresAt: Date.now() + 86400000,
    dismissedAt: null, sharedAt: null, feedItemId: null, earnedVia: "week_finalization" });
  await deliverMilestoneNotification(uid, "mode_score_90");
  expect(sendPushNotificationToUser).toHaveBeenCalledWith(expect.objectContaining({ title: "Mode Score 90 reached" }));
});
