/// <reference types="jest" />
import { Timestamp } from "firebase-admin/firestore";
import { db } from "../../lib/firebaseAdmin.js";
import { prepareActivityDayMilestone, handleMilestoneAction, handleUpdateMilestoneSharing, prepareMilestoneFinalization } from "../../functions/milestone.js";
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
  for (const name of ["userWeekAggregates", "userMonthAggregates", "workouts", "feedItems"]) {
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
test("dismissal persists while allowing one historical share", async () => {
  const id = await earn();
  await handleMilestoneAction(uid, { id }, "dismiss");
  const first = (await events()).docs[0].get("dismissedAt");
  await handleMilestoneAction(uid, { id }, "dismiss");
  expect((await events()).docs[0].get("dismissedAt")).toBe(first);
  expect((await handleMilestoneAction(uid, { id }, "share")).feedItemId).toBeTruthy();
});
test("expired milestones remain shareable but unauthorized requests are rejected", async () => {
  const id = await earn();
  await expect(handleMilestoneAction(undefined, { id }, "share")).rejects.toMatchObject({ code: "unauthenticated" });
  await expect(handleMilestoneAction(friend, { id }, "share")).rejects.toMatchObject({ code: "not-found" });
  await expect(handleMilestoneAction(uid, { id, threshold: 52 }, "share")).rejects.toMatchObject({ code: "invalid-argument" });
  await db.doc(`users/${uid}/milestones/${id}`).update({ expiresAt: Date.now() - 1 });
  expect((await handleMilestoneAction(uid, { id }, "share")).feedItemId).toBeTruthy();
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

const sharingRef = () => db.doc(`users/${uid}/milestoneSettings/sharing`);
const posts = () => db.collection("feedItems").where("actorUid", "==", uid).get();

test("default-off milestones remain private and the preference only affects its owner", async () => {
  await handleUpdateMilestoneSharing(friend, { enabled: true });
  await earn();
  expect((await posts()).empty).toBe(true);
  expect((await events()).docs[0].get("sharedAt")).toBeNull();
});
test("automatic sharing publishes once and uses the existing friends delivery", async () => {
  await sharingRef().set({ enabled: true, enabledAt: end - 1 });
  const id = await earn();
  const event = (await events()).docs[0].data();
  expect(event.sharedVia).toBe("automatic");
  expect(event.dismissedAt).toBeNull();
  expect((await db.doc(`userFeeds/${uid}/items/${event.feedItemId}`).get()).exists).toBe(true);
  await deliverMilestone(event.feedItemId);
  expect((await db.doc(`userFeeds/${friend}/items/${event.feedItemId}`).get()).exists).toBe(true);
  await record(week(4));
  await Promise.all([handleMilestoneAction(uid, { id }, "share"), handleMilestoneAction(uid, { id }, "share")]);
  expect((await posts()).size).toBe(1);
  expect((await events()).docs[0].get("sharedVia")).toBe("automatic");
});
test("opting in after a week ended does not auto-share it when finalization is delayed", async () => {
  await handleUpdateMilestoneSharing(uid, { enabled: true });
  await earn();
  expect((await posts()).empty).toBe(true);
});
test("enabling does not publish existing milestones, which remain manually shareable", async () => {
  const id = await earn();
  await handleUpdateMilestoneSharing(uid, { enabled: true });
  expect((await posts()).empty).toBe(true);
  await handleMilestoneAction(uid, { id }, "share");
  expect((await events()).docs[0].get("sharedVia")).toBe("manual");
});
test("disabling preserves published posts and stops subsequent automatic publication", async () => {
  await sharingRef().set({ enabled: true, enabledAt: end - 1 });
  await earn();
  await handleUpdateMilestoneSharing(uid, { enabled: false });
  for (let i = 5; i <= 12; i++) await record(week(i), Timestamp.fromMillis(end + (i - 4) * weekMs + 1000));
  expect((await posts()).size).toBe(1);
  const twelve = (await events()).docs.find((doc) => doc.get("threshold") === 12)!;
  expect(twelve.get("sharedAt")).toBeNull();
});
test("re-enabling starts a new opt-in window; repeated enables preserve that boundary", async () => {
  await sharingRef().set({ enabled: true, enabledAt: end - 1 });
  await handleUpdateMilestoneSharing(uid, { enabled: false });
  const first = await handleUpdateMilestoneSharing(uid, { enabled: true });
  expect(first.enabledAt).toBeGreaterThan(end);
  expect(await handleUpdateMilestoneSharing(uid, { enabled: true })).toEqual(first);
  await earn();
  expect((await posts()).empty).toBe(true);
});
test("automatically shared announcements can be dismissed without deleting their post", async () => {
  await sharingRef().set({ enabled: true, enabledAt: end - 1 });
  const id = await earn();
  await handleMilestoneAction(uid, { id }, "dismiss");
  expect((await events()).docs[0].get("dismissedAt")).not.toBeNull();
  expect((await posts()).size).toBe(1);
});
test("preference updates require authentication and strict input; timestamps cannot be forged", async () => {
  await expect(handleUpdateMilestoneSharing(undefined, { enabled: true })).rejects.toMatchObject({ code: "unauthenticated" });
  for (const input of [{ enabled: "true" }, { enabled: true, enabledAt: 0 }, { enabled: true, uid: friend }, {}]) {
    await expect(handleUpdateMilestoneSharing(uid, input)).rejects.toMatchObject({ code: "invalid-argument" });
  }
  await expect(handleUpdateMilestoneSharing("missing-user", { enabled: true })).rejects.toMatchObject({ code: "not-found" });
  await db.doc(`accountDeletions/${uid}`).set({ uid });
  await expect(handleUpdateMilestoneSharing(uid, { enabled: true })).rejects.toMatchObject({ code: "failed-precondition" });
});
test("a disabled preference wins when it commits before week finalization", async () => {
  await sharingRef().set({ enabled: true, enabledAt: end - 1 });
  for (let i = 1; i <= 3; i++) await record(week(i));
  await handleUpdateMilestoneSharing(uid, { enabled: false });
  await record(week(4));
  expect((await posts()).empty).toBe(true);
});

async function activeDay(date: string, sessionId = `activity-${date}`, clock = Timestamp.now()) {
  const monthId = date.slice(0, 7);
  await db.runTransaction(async (tx) => {
    const write = await prepareActivityDayMilestone(tx, uid, sessionId, "activity-week", monthId, date, clock);
    write();
    tx.set(db.doc(`userMonthAggregates/${uid}_${monthId}`), {
      uid, workoutCountByDate: { [date]: 1 },
    }, { merge: true });
    tx.set(db.doc(`workouts/${sessionId}`), { uid });
  });
}
async function seedActivity(count: number) {
  const dates: Record<string, number> = {};
  for (let i = 0; i < count; i++) dates[new Date(Date.UTC(2020, 0, 1 + i)).toISOString().slice(0, 10)] = 2;
  await db.doc(`userMonthAggregates/${uid}_history`).set({ uid, workoutCountByDate: dates });
}
test.each([10, 25, 50, 100, 250, 500, 1000])("earns %i lifetime days without issuing historical thresholds", async (threshold) => {
  await seedActivity(threshold - 1);
  await activeDay("2026-12-06");
  expect((await events()).docs.map((doc) => doc.get("threshold"))).toEqual([threshold]);
  expect((await db.doc(`users/${uid}/milestoneState/activityDays`).get()).get("count")).toBe(threshold);
});
test("same-day concurrent workouts and session retries do not duplicate activity or awards", async () => {
  await seedActivity(9);
  await Promise.all([activeDay("2026-12-06", "activity-one"), activeDay("2026-12-06", "activity-two")]);
  await activeDay("2026-12-07", "activity-one");
  expect((await events()).size).toBe(1);
  expect((await db.doc(`users/${uid}/milestoneState/activityDays`).get()).get("count")).toBe(10);
});
test("historical duplicates count once and an already-active date earns nothing", async () => {
  await seedActivity(9);
  await db.doc(`userMonthAggregates/${uid}_duplicate`).set({ uid, workoutCountByDate: { "2020-01-01": 5 } });
  await activeDay("2020-01-01");
  expect((await events()).empty).toBe(true);
  expect((await db.doc(`users/${uid}/milestoneState/activityDays`).get()).get("count")).toBe(9);
});
test("historical progress above thresholds produces no backlog", async () => {
  await seedActivity(73);
  await activeDay("2026-12-06");
  expect((await events()).empty).toBe(true);
});
test.each([false, true])("activity milestones support manual/automatic sharing (automatic=%s)", async (automatic) => {
  await seedActivity(9);
  if (automatic) await handleUpdateMilestoneSharing(uid, { enabled: true });
  await activeDay("2026-12-06");
  const event = (await events()).docs[0];
  const first = await handleMilestoneAction(uid, { id: event.id }, "share");
  const second = await handleMilestoneAction(uid, { id: event.id }, "share");
  expect(second.feedItemId).toBe(first.feedItemId);
  const post = await db.doc(`feedItems/${first.feedItemId}`).get();
  expect(post.get("type")).toBe("activity_days_milestone");
  expect(post.get("currentWeekStreak")).toBeNull();
  expect((await event.ref.get()).get("sharedVia")).toBe(automatic ? "automatic" : "manual");
  await deliverMilestone(first.feedItemId!);
  expect((await db.doc(`userFeeds/${friend}/items/${first.feedItemId}`).get()).exists).toBe(true);
});

test("activity progress survives month changes and inactivity without repeating an award", async () => {
  await seedActivity(9);
  await activeDay("2026-11-30");
  await activeDay("2026-12-01");
  await activeDay("2027-03-01");
  expect((await db.doc(`users/${uid}/milestoneState/activityDays`).get()).get("count")).toBe(12);
  expect((await events()).docs.map((doc) => doc.id)).toEqual(["activity_days_10"]);
});
test("activity posts are not delivered to a blocked friend", async () => {
  await seedActivity(9);
  await handleUpdateMilestoneSharing(uid, { enabled: true });
  await activeDay("2026-12-06");
  const postId = (await events()).docs[0].get("feedItemId");
  await db.doc(`users/${friend}/blockedUsers/${uid}`).set({ uid });
  await deliverMilestone(postId);
  expect((await db.doc(`userFeeds/${friend}/items/${postId}`).get()).exists).toBe(false);
});

test("late streak finalization retains history without an announcement or automatic post", async () => {
  await sharingRef().set({ enabled: true, enabledAt: end - weekMs });
  const late = Timestamp.fromMillis(end + 9 * 86400000);
  for (let i = 1; i <= 4; i++) await record(week(i), late);
  const event = (await events()).docs[0];
  expect(event.get("threshold")).toBe(4);
  expect(event.get("expiresAt")).toBeLessThan(late.toMillis());
  expect(event.get("sharedAt")).toBeNull();
  expect((await posts()).empty).toBe(true);
});
test("historical sharing is idempotent and never recreates a deleted shared post", async () => {
  const id = await earn();
  await db.doc(`users/${uid}/milestones/${id}`).update({ expiresAt: 1, dismissedAt: 1 });
  const first = await handleMilestoneAction(uid, { id }, "share");
  await db.doc(`feedItems/${first.feedItemId}`).delete();
  const second = await handleMilestoneAction(uid, { id }, "share");
  expect(second.feedItemId).toBe(first.feedItemId);
  expect((await db.doc(`feedItems/${first.feedItemId}`).get()).exists).toBe(false);
  expect((await db.doc(`users/${uid}/milestones/${id}`).get()).exists).toBe(true);
});
