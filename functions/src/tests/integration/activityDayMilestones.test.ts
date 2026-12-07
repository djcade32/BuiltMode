/// <reference types="jest" />
import { Timestamp } from "firebase-admin/firestore";
import { handleCreateUserProfile } from "../../functions/user.js";
import { handleCompleteWorkout } from "../../functions/workout.js";
import { handleGetWeekId, handleGetWeekWindow } from "../../utils/weekId.js";
import { db } from "../../lib/firebaseAdmin.js";

if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.GCLOUD_PROJECT?.startsWith("demo-")) {
  throw new Error("Activity milestone tests require a demo project and Firestore emulator.");
}
const uid = "activity-completion-test";
const username = "activitycompletiontest";
async function clean() {
  await db.recursiveDelete(db.doc(`users/${uid}`));
  await db.recursiveDelete(db.doc(`userFeeds/${uid}`));
  for (const collection of ["publicProfiles", "userStats", "leaderboardEntries"]) {
    await db.doc(`${collection}/${uid}`).delete();
  }
  await db.doc(`usernames/${username}`).delete();
  for (const collection of ["workouts", "userWeekAggregates", "userMonthAggregates", "feedItems"]) {
    const docs = await db.collection(collection).where(collection === "feedItems" ? "actorUid" : "uid", "==", uid).get();
    for (const doc of docs.docs) await db.recursiveDelete(doc.ref);
  }
  const days = await db.collectionGroup("days").where("uid", "==", uid).get();
  for (const day of days.docs) await day.ref.delete();
}
beforeEach(async () => {
  await clean();
  await handleCreateUserProfile(uid, {
    username, displayName: "Activity Test", goal: "BUILD MUSCLE", homeTimezone: "America/New_York",
    weeklyTargetDays: 3, metrics: { height: 70, weight: 180, bodyFatPercentage: 16, system: "IMPERIAL" },
  });
  // Historical days provide the baseline; multiple sets/workouts are not additional days.
  await db.doc(`userMonthAggregates/${uid}_2020-01`).set({
    uid, workoutCountByDate: Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`2020-01-0${i + 1}`, 3])),
  });
});
afterAll(async () => { await clean(); await db.terminate(); });
function complete(sessionId: string) {
  return handleCompleteWorkout(uid, {
    sessionId, name: "Test", workoutType: "strength", duration: 60,
    exercises: [{ id: "exercise", name: "Push Up", metricType: "reps_only", units: null,
      sets: [{ id: "set", reps: 10, completed: true }] }],
  });
}
test.each([false, true])("completion counts practice and deload activity (deload=%s)", async (deload) => {
  if (deload) {
    const weekId = handleGetWeekId(new Date(), "America/New_York");
    const window = handleGetWeekWindow(new Date(), "America/New_York");
    await db.doc(`userWeekAggregates/${uid}_${weekId}`).set({
      uid, ...window, isDeloadWeek: true, isOfficialWeek: true,
      activeDaysThisWeek: 0, weeklyTargetDays: 3, modeScore: 0,
      streakWeeks: 0, streakStatus: "inactive", metTargetThisWeek: false, finalizedAt: null,
    });
    await db.doc(`users/${uid}`).update({ officialStartWeekId: "2020-01-06" });
  }
  const first = await complete("activity-completion-one");
  expect(first.isOfficialWeek).toBe(deload);
  expect((await db.doc(`userWeekAggregates/${uid}_${first.weekId}`).get()).get("isDeloadWeek")).toBe(deload);
  await complete("activity-completion-two");
  const event = await db.doc(`users/${uid}/milestones/activity_days_10`).get();
  expect(event.exists).toBe(true);
  expect(event.get("workoutSessionId")).toBe("activity-completion-one");
  expect(event.get("earnedVia")).toBe("workout");
  expect(event.get("type")).toBe("activity_days_milestone");
  expect(event.get("sharedAt")).toBeNull();
  expect((await db.doc(`users/${uid}/milestoneState/activityDays`).get()).get("count")).toBe(10);
  expect((await db.collection(`users/${uid}/milestones`).get()).size).toBe(1);
  expect(first.sessionId).toBe("activity-completion-one");
  const saved = await db.doc("workouts/activity-completion-one").get();
  expect(saved.get("completedAt")).toBeInstanceOf(Timestamp);
});
test("failed completion does not advance activity progress", async () => {
  await db.doc(`userStats/${uid}`).delete();
  await expect(complete("activity-completion-failed")).rejects.toThrow();
  expect((await db.doc(`users/${uid}/milestoneState/activityDays`).get()).exists).toBe(false);
  expect((await db.collection(`users/${uid}/milestones`).get()).empty).toBe(true);
});
