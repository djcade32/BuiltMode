/// <reference types="jest" />
import { Timestamp } from "firebase-admin/firestore";
import { db } from "../../lib/firebaseAdmin.js";
import { handleMilestoneAction, prepareMilestoneFinalization } from "../../functions/milestone.js";
import { deliverMilestone } from "../../triggers/deliverMilestonePost.js";
import { finalizeWeekAggregate } from "../../scheduled/finalizeExpiredWeeks.js";
import { UserWeekAggregate } from "../../types/workout.js";
if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.GCLOUD_PROJECT?.startsWith("demo-")) {
  throw new Error("Milestone tests require a demo project and Firestore emulator.");
}
const uid = "milestone-owner";
const friend = "milestone-friend";
const end = Date.now() - 3600000;
const weekMs = 7 * 86400000;
const now = Timestamp.now();
const week = (index: number, changes = {}): UserWeekAggregate => ({
  uid, weekId: `week-${index}`, weekStartAt: Timestamp.fromMillis(end + (index - 4) * weekMs - weekMs),
  weekEndAt: Timestamp.fromMillis(end + (index - 4) * weekMs), isOfficialWeek: true, isDeloadWeek: false,
  activeDaysThisWeek: 3, weeklyTargetDays: 3, metTargetThisWeek: true, finalizedAt: null,
  streakWeeks: index, ...changes,
} as UserWeekAggregate);
async function record(item: UserWeekAggregate, clock = now) {
  await db.runTransaction(async (tx) => {
    const write = await prepareMilestoneFinalization(tx, item, clock);
    write();
    tx.set(db.doc(`userWeekAggregates/${uid}_${item.weekId}`), { ...item, finalizedAt: clock });
  });
}
const events = () => db.collection(`users/${uid}/milestones`).get();
async function earn() {
  for (let i = 1; i <= 4; i++) await record(week(i));
  return (await events()).docs[0].id;
}
async function clean() {
  for (const id of [uid, friend]) {
    await db.recursiveDelete(db.doc(`users/${id}`));
    await db.recursiveDelete(db.doc(`userFeeds/${id}`));
    await db.doc(`userStats/${id}`).delete();
    await db.doc(`leaderboardEntries/${id}`).delete();
    await db.doc(`accountDeletions/${id}`).delete();
  }
  for (const name of ["userWeekAggregates", "feedItems"]) {
    const docs = await db.collection(name).where(name === "feedItems" ? "actorUid" : "uid", "==", uid).get();
    for (const doc of docs.docs) await db.recursiveDelete(doc.ref);
  }
}
beforeEach(async () => {
  await clean();
  await db.doc(`users/${uid}`).set({ uid, displayName: "Owner", username: "owner" });
  await db.doc(`users/${friend}`).set({ uid: friend });
  await db.doc(`users/${uid}/friends/${friend}`).set({ uid: friend });
});
afterAll(async () => { await clean(); await db.terminate(); });

test("four finalized weeks earn one milestone; repeat finalization is harmless", async () => {
  await earn();
  await record(week(4));
  expect((await events()).size).toBe(1);
  expect((await events()).docs[0].data()).toMatchObject({ threshold: 4, achievedAt: end, sharedAt: null });
});
test("practice does not count and deload pauses", async () => {
  await record(week(0, { isOfficialWeek: false }));
  for (let i = 1; i <= 3; i++) await record(week(i));
  await record(week(4, { isDeloadWeek: true }));
  expect((await events()).empty).toBe(true);
  await record(week(5), Timestamp.fromMillis(end + weekMs + 1000));
  expect((await events()).size).toBe(1);
});
test("a missed week resets the streak; a rebuilt streak can earn the threshold again", async () => {
  await earn();
  await record(week(5, { activeDaysThisWeek: 0, metTargetThisWeek: false }));
  for (let i = 6; i <= 9; i++) await record(week(i), Timestamp.fromMillis(end + (i - 4) * weekMs + 1000));
  const result = await events();
  expect(result.size).toBe(2);
  expect(new Set(result.docs.map((doc) => doc.get("streakId"))).size).toBe(2);
});
test("baseline preserves historical progress without publishing old milestones", async () => {
  for (let i = 1; i <= 11; i++) await db.doc(`userWeekAggregates/${uid}_week-${i}`).set({ ...week(i), finalizedAt: now });
  await record(week(12), Timestamp.fromMillis(end + 8 * weekMs + 1000));
  expect((await events()).docs.map((doc) => doc.get("threshold"))).toEqual([12]);
});
test("counts finalized weeks rather than a mutable global streak value", async () => {
  for (let i = 1; i <= 4; i++) await record(week(i, { streakWeeks: 99 }));
  expect((await events()).docs[0].get("threshold")).toBe(4);
});
test("missing weeks break continuity and pending earlier weeks cannot be skipped", async () => {
  await record(week(1)); await record(week(2)); await record(week(4));
  expect((await events()).empty).toBe(true);
  await db.doc(`users/${uid}/milestoneState/streak`).delete();
  await db.doc(`userWeekAggregates/${uid}_week-3`).set(week(3));
  await expect(record(week(5))).rejects.toMatchObject({ code: "failed-precondition" });
});
test("concurrent share requests publish once and delivery retries do not overwrite recipients", async () => {
  const id = await earn();
  const results = await Promise.all([handleMilestoneAction(uid, { id }, "share"), handleMilestoneAction(uid, { id }, "share")]);
  expect(results[0].feedItemId).toBe(results[1].feedItemId);
  const postId = results[0].feedItemId!;
  await deliverMilestone(postId);
  const recipient = db.doc(`userFeeds/${friend}/items/${postId}`);
  await recipient.update({ respectCount: 10 });
  await deliverMilestone(postId);
  expect((await recipient.get()).get("respectCount")).toBe(10);
  expect((await db.collection("feedItems").where("actorUid", "==", uid).get()).size).toBe(1);
  expect((await events()).docs[0].get("sharedAt")).not.toBeNull();
});
test.each(["blocked", "removed", "deleting", "post-removed"])("delivery respects %s state", async (condition) => {
  const id = await earn();
  const { feedItemId } = await handleMilestoneAction(uid, { id }, "share");
  if (condition === "blocked") await db.doc(`users/${friend}/blockedUsers/${uid}`).set({ uid });
  if (condition === "removed") await db.doc(`users/${uid}/friends/${friend}`).delete();
  if (condition === "deleting") await db.doc(`accountDeletions/${friend}`).set({ uid: friend });
  if (condition === "post-removed") await db.doc(`feedItems/${feedItemId}`).delete();
  await deliverMilestone(feedItemId!);
  expect((await db.doc(`userFeeds/${friend}/items/${feedItemId}`).get()).exists).toBe(false);
});
test("dismissal persists, is idempotent, and prevents later sharing", async () => {
  const id = await earn();
  await handleMilestoneAction(uid, { id }, "dismiss");
  const first = (await events()).docs[0].get("dismissedAt");
  await handleMilestoneAction(uid, { id }, "dismiss");
  expect((await events()).docs[0].get("dismissedAt")).toBe(first);
  await expect(handleMilestoneAction(uid, { id }, "share")).rejects.toMatchObject({ code: "failed-precondition" });
});
test("expired, unauthenticated, other-account and deleting-account requests are rejected", async () => {
  const id = await earn();
  await expect(handleMilestoneAction(undefined, { id }, "share")).rejects.toMatchObject({ code: "unauthenticated" });
  await expect(handleMilestoneAction(friend, { id }, "share")).rejects.toMatchObject({ code: "not-found" });
  await expect(handleMilestoneAction(uid, { id, threshold: 52 }, "share")).rejects.toMatchObject({ code: "invalid-argument" });
  await db.doc(`users/${uid}/milestones/${id}`).update({ expiresAt: Date.now() - 1 });
  await expect(handleMilestoneAction(uid, { id }, "share")).rejects.toMatchObject({ code: "failed-precondition" });
  await db.doc(`accountDeletions/${uid}`).set({ uid });
  await expect(handleMilestoneAction(uid, { id }, "dismiss")).rejects.toMatchObject({ code: "failed-precondition" });
});

test("the real finalizer commits the milestone atomically without changing streak credit", async () => {
  for (let i = 1; i <= 3; i++) await record(week(i));
  await db.doc(`users/${uid}`).set({ homeTimezone: "America/New_York", officialWeekStatus: "official", weeklyTargetDays: 3 }, { merge: true });
  await db.doc(`userStats/${uid}`).set({ currentWeekStreak: 4, bestWeekStreak: 4, modeScore: 70 });
  const item = week(4, { weekId: "2026-11-30", streakCreditedAt: now, streakStatus: "active" });
  const path = `userWeekAggregates/${uid}_${item.weekId}`;
  await db.doc(path).set(item);
  await finalizeWeekAggregate(path, now);
  expect((await events()).size).toBe(1);
  expect((await db.doc(path).get()).get("finalizedAt")).not.toBeNull();
  expect((await db.doc(`userStats/${uid}`).get()).get("currentWeekStreak")).toBe(4);
  await finalizeWeekAggregate(path, now);
  expect((await events()).size).toBe(1);
});
