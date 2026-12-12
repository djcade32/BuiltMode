/// <reference types="jest" />
import { Timestamp } from "firebase-admin/firestore";
import { db } from "../../lib/firebaseAdmin.js";
import { prepareModeScoreMilestone, handleMilestoneAction, handleUpdateMilestoneSharing } from "../../functions/milestone.js";
import { handleCreateUserProfile } from "../../functions/user.js";
import { handleCompleteWorkout } from "../../functions/workout.js";
import { finalizeWeekAggregate } from "../../scheduled/finalizeExpiredWeeks.js";
import { handleGetWeekWindow } from "../../utils/weekId.js";
import { deliverMilestone } from "../../triggers/deliverMilestonePost.js";

if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.GCLOUD_PROJECT?.startsWith("demo-")) {
  throw new Error("Mode Score tests require a demo project and Firestore emulator.");
}
const uid = "score-milestone-test";
const friend = "score-milestone-friend";
const events = () => db.collection(`users/${uid}/milestones`).get();
async function clean() {
  for (const id of [uid, friend]) {
    await db.recursiveDelete(db.doc(`users/${id}`));
    await db.recursiveDelete(db.doc(`userFeeds/${id}`));
    for (const name of ["publicProfiles", "userStats", "leaderboardEntries"]) await db.doc(`${name}/${id}`).delete();
  }
  await db.doc("usernames/scoremilestonetest").delete();
  for (const name of ["userWeekAggregates", "userMonthAggregates", "workouts", "feedItems"]) {
    const docs = await db.collection(name).where(name === "feedItems" ? "actorUid" : "uid", "==", uid).get();
    for (const doc of docs.docs) await db.recursiveDelete(doc.ref);
  }
  const days = await db.collectionGroup("days").where("uid", "==", uid).get();
  for (const day of days.docs) await day.ref.delete();
}
beforeEach(async () => {
  await clean();
  await handleCreateUserProfile(uid, {
    username: "scoremilestonetest", displayName: "Score Test", goal: "BUILD MUSCLE",
    homeTimezone: "America/New_York", weeklyTargetDays: 3,
    metrics: { height: 70, weight: 180, bodyFatPercentage: 16, system: "IMPERIAL" },
  });
});
afterAll(async () => { await clean(); await db.terminate(); });
async function record(score: number, overrides = {}) {
  const now = Timestamp.now();
  await db.runTransaction(async (tx) => {
    const write = await prepareModeScoreMilestone(tx, {
      uid, weekId: "2026-11-30", score, previousScore: 0, scoreVersion: 2,
      now, achievedAt: now.toMillis(), ...overrides,
    });
    write();
  });
}
test.each([75, 90, 100])("records all thresholds up to %i but only announces the highest", async (score) => {
  await record(score);
  const docs = (await events()).docs;
  expect(docs.map((doc) => doc.get("threshold")).sort((a,b) => a-b)).toEqual([75,90,100].filter((v) => v <= score));
  expect(docs.filter((doc) => doc.get("expiresAt") > Date.now()).map((doc) => doc.get("threshold"))).toEqual([score]);
  expect(docs.every((doc) => doc.get("scoreVersion") === 2 && doc.get("score") === score)).toBe(true);
});
test("below threshold earns nothing; crossing does not require an exact score", async () => {
  await record(74);
  expect((await events()).empty).toBe(true);
  await record(78);
  expect((await events()).docs.map((doc) => doc.id)).toEqual(["mode_score_75"]);
});
test("decline, recovery, concurrent retries and a new formula version never re-award", async () => {
  await record(90);
  const original = (await db.doc(`users/${uid}/milestones/mode_score_90`).get()).data();
  await record(40);
  await Promise.all([record(90), record(90, { scoreVersion: 3 })]);
  expect((await events()).size).toBe(2);
  expect((await db.doc(`users/${uid}/milestones/mode_score_90`).get()).data()).toEqual(original);
  expect((await db.doc(`users/${uid}/milestoneState/modeScore`).get()).get("highestScore")).toBe(90);
}, 60000);
test("current and retained historical scores initialize progress without a backlog", async () => {
  await db.doc(`userWeekAggregates/${uid}_history`).set({ uid, isOfficialWeek: true, isDeloadWeek: false, modeScore: 92 });
  await record(95, { previousScore: 80 });
  expect((await events()).empty).toBe(true);
  await record(100);
  expect((await events()).docs.map((doc) => doc.id)).toEqual(["mode_score_100"]);
});
test("current score alone also preserves prior thresholds", async () => {
  await record(90, { previousScore: 90 });
  expect((await events()).empty).toBe(true);
});
test("only the highest crossing is shared automatically; lower records can be shared from history", async () => {
  await handleUpdateMilestoneSharing(uid, { enabled: true });
  await record(100);
  expect((await events()).docs.filter((doc) => doc.get("sharedAt")).map((doc) => doc.id)).toEqual(["mode_score_100"]);
  expect((await handleMilestoneAction(uid, { id: "mode_score_75" }, "share")).feedItemId).toBeTruthy();
  const first = await handleMilestoneAction(uid, { id: "mode_score_100" }, "share");
  const second = await handleMilestoneAction(uid, { id: "mode_score_100" }, "share");
  expect(first.feedItemId).toBe(second.feedItemId);
});
test("manual sharing uses the score feed type and respects blocks", async () => {
  await record(75);
  const { feedItemId } = await handleMilestoneAction(uid, { id: "mode_score_75" }, "share");
  expect((await db.doc(`feedItems/${feedItemId}`).get()).get("type")).toBe("mode_score_milestone");
  await db.doc(`users/${friend}`).set({ uid: friend });
  await db.doc(`users/${uid}/friends/${friend}`).set({ uid: friend });
  await db.doc(`users/${friend}/blockedUsers/${uid}`).set({ uid });
  await deliverMilestone(feedItemId!);
  expect((await db.doc(`userFeeds/${friend}/items/${feedItemId}`).get()).exists).toBe(false);
  await db.doc(`users/${friend}/blockedUsers/${uid}`).delete();
  await deliverMilestone(feedItemId!);
  expect((await db.doc(`userFeeds/${friend}/items/${feedItemId}`).get()).exists).toBe(true);
});
test("late finalization cannot announce or automatically share expired achievements", async () => {
  await handleUpdateMilestoneSharing(uid, { enabled: true });
  await record(75, { achievedAt: Date.now() - 8 * 86400000 });
  const event = (await events()).docs[0];
  expect(event.get("expiresAt")).toBeLessThan(Date.now());
  expect(event.get("sharedAt")).toBeNull();
});
async function setupWeek(ended = false, overrides = {}) {
  const date = new Date(Date.now() - (ended ? 7 * 86400000 : 0));
  const window = handleGetWeekWindow(date, "America/New_York");
  await db.doc(`users/${uid}`).update({ officialStartWeekId: "2020-01-06", officialWeekStatus: "official" });
  await db.doc(`userStats/${uid}`).update({ modeScore: 70, currentWeekStreak: 5, bestWeekStreak: 5 });
  const path = `userWeekAggregates/${uid}_${window.weekId}`;
  await db.doc(path).set({
    uid, ...window, isOfficialWeek: true, isDeloadWeek: false, activeDaysThisWeek: ended ? 3 : 2,
    weeklyTargetDays: 3, modeScore: 70, streakWeeks: 5, streakStatus: "inactive",
    metTargetThisWeek: ended, finalizedAt: null, ...overrides,
  });
  return path;
}
function complete() {
  return handleCompleteWorkout(uid, {
    sessionId: "score-completion", name: "Test", workoutType: "strength", duration: 60,
    exercises: [{ id: "exercise", name: "Push Up", metricType: "reps_only", units: null,
      sets: [{ id: "set", reps: 10, completed: true }] }],
  });
}
test("real workout completion awards the threshold atomically", async () => {
  await setupWeek();
  expect((await complete()).modeScore).toBeGreaterThanOrEqual(75);
  expect((await db.doc(`users/${uid}/milestones/mode_score_75`).get()).get("workoutSessionId")).toBe("score-completion");
  expect((await db.doc(`users/${uid}/milestones/mode_score_75`).get()).exists).toBe(true);
});
test.each(["practice", "deload"])("workout completion excludes %s weeks", async (kind) => {
  await setupWeek(false, { isDeloadWeek: kind === "deload" });
  if (kind === "practice") await db.doc(`users/${uid}`).update({ officialStartWeekId: "2099-01-01" });
  await complete();
  expect((await db.doc(`users/${uid}/milestoneState/modeScore`).get()).exists).toBe(false);
});
test("real weekly finalization awards once without reads after writes", async () => {
  const path = await setupWeek(true);
  const now = Timestamp.now();
  expect((await finalizeWeekAggregate(path, now)).status).toBe("finalized");
  expect((await db.doc(`users/${uid}/milestones/mode_score_75`).get()).get("workoutSessionId")).toBeUndefined();
  expect((await db.doc(`users/${uid}/milestones/mode_score_75`).get()).exists).toBe(true);
  expect((await finalizeWeekAggregate(path, now)).status).toBe("skipped");
});
