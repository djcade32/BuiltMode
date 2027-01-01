/// <reference types="jest" />
import { Timestamp } from "firebase-admin/firestore";
import {
  getExerciseProgress,
  getWeeklyProgress,
  listTemplates,
  listWorkouts,
  saveAiPermissions,
} from "../../functions/aiTraining";
import { db } from "../../lib/firebaseAdmin.js";
import { subtractWeeks } from "../../utils/time";
import { handleGetWeekId } from "../../utils/weekId";

const UID = "ai-training-user";
const OTHER_UID = "ai-training-other-user";
const TIMEZONE = "America/New_York";
const READ_ONLY = { canReadTraining: true, canEditTemplates: false };

const bench = {
  id: "e1", exerciseId: "bench-press", name: "Bench Press", metricType: "weight_reps", units: "kg",
  sets: [{ id: "s1", reps: 5, weight: 100, completed: true, calories: 12 }],
};
const run = {
  id: "e2", exerciseId: "outdoor-running", name: "Outdoor Running", metricType: "distance", units: "km",
  sets: [{ id: "s2", distanceMiles: 5 }],
};

const saveWorkout = (id: string, day: string, overrides = {}) => db.doc(`workouts/${id}`).set({
  sessionId: id, uid: UID, status: "completed", name: `Workout ${id}`, workoutType: "strength", notes: "",
  completedAt: Timestamp.fromDate(new Date(`${day}T15:00:00Z`)), localDateKey: day, duration: 3600,
  photoUrl: "https://example.test/private.jpg", exercises: [bench], exerciseIds: ["bench-press"],
  ...overrides,
});

const saveTemplate = (id: string, uid: string) => db.doc(`templates/${id}`).set({
  id, uid, name: id, workoutType: "strength", notes: "", exercises: [bench], completedAt: Timestamp.now(),
});

const saveWeek = (weekId: string, uid = UID) => db.doc(`userWeekAggregates/${uid}_${weekId}`).set({
  uid, weekId, isOfficialWeek: true, isDeloadWeek: false, weeklyTargetDays: 4, activeDaysThisWeek: 3,
  metTargetThisWeek: false,
});

const clearTestData = async () => {
  for (const uid of [UID, OTHER_UID]) {
    for (const collection of ["workouts", "templates", "userWeekAggregates"]) {
      const docs = await db.collection(collection).where("uid", "==", uid).get();
      await Promise.all(docs.docs.map((doc) => doc.ref.delete()));
    }
    await db.recursiveDelete(db.doc(`users/${uid}`));
    for (const path of ["userStats", "aiConnections", "accountDeletions"]) await db.doc(`${path}/${uid}`).delete();
  }
};

beforeEach(async () => {
  await clearTestData();
  await db.doc(`users/${UID}`).set({ uid: UID, homeTimezone: TIMEZONE, weeklyTargetDays: 4 });
  await db.doc(`aiConnections/${UID}`).set({ uid: UID });
  await saveAiPermissions(UID, READ_ONLY);
});
afterAll(clearTestData);

describe("training access", () => {
  const readAll = [
    () => listWorkouts(UID, {}),
    () => getExerciseProgress(UID, { exerciseId: "bench-press" }),
    () => getWeeklyProgress(UID, {}),
    () => listTemplates(UID, {}),
  ];

  it("blocks every tool for people who connected before the choice existed", async () => {
    await db.doc(`aiConnections/${UID}`).set({ uid: UID });
    for (const read of readAll) await expect(read()).rejects.toMatchObject({ code: "permission-denied" });
  });

  it("blocks every tool once the user turns access off or deletes their account", async () => {
    await saveAiPermissions(UID, { canReadTraining: false, canEditTemplates: true });
    for (const read of readAll) await expect(read()).rejects.toMatchObject({ code: "permission-denied" });

    await saveAiPermissions(UID, READ_ONLY);
    await db.doc(`accountDeletions/${UID}`).set({ status: "pending" });
    for (const read of readAll) await expect(read()).rejects.toMatchObject({ code: "failed-precondition" });
  });

  it("never allows editing without reading", async () => {
    await saveAiPermissions(UID, { canReadTraining: false, canEditTemplates: true });
    expect((await db.doc(`aiConnections/${UID}`).get()).get("canEditTemplates")).toBe(false);
  });

  it("does not recreate a connection that was deleted", async () => {
    await db.doc(`aiConnections/${UID}`).delete();
    await expect(saveAiPermissions(UID, READ_ONLY)).rejects.toThrow();
    expect((await db.doc(`aiConnections/${UID}`).get()).exists).toBe(false);
  });
});

describe("listWorkouts", () => {
  it("returns only the user's own workouts, newest first, without private fields", async () => {
    await saveWorkout("ai-old", "2026-12-01");
    await saveWorkout("ai-new", "2026-12-03", { exercises: [run] });
    await saveWorkout("ai-voided", "2026-12-04", { status: "voided" });
    await saveWorkout("ai-other", "2026-12-05", { uid: OTHER_UID });

    const { workouts } = await listWorkouts(UID, {});

    expect(workouts.map(({ name }) => name)).toEqual(["Workout ai-new", "Workout ai-old"]);
    expect(workouts[0].exercises[0]).toMatchObject({ unit: "km", sets: [{ distance: 5 }] });
    expect(workouts[1]).toMatchObject({ date: "2026-12-01", durationMinutes: 60 });
    expect(workouts[1].exercises[0]).toMatchObject({ unit: "kg", sets: [{ reps: 5, weight: 100 }] });
    expect(JSON.stringify(workouts)).not.toMatch(/photo|calories|uid/i);
  });

  it("pages to older workouts and limits how many it returns", async () => {
    await saveWorkout("ai-1", "2026-12-01");
    await saveWorkout("ai-2", "2026-12-02");

    const { workouts: [newest] } = await listWorkouts(UID, { limit: 1 });
    const { workouts: older } = await listWorkouts(UID, { completedBefore: newest.completedAt });

    expect(older.map(({ name }) => name)).toEqual(["Workout ai-1"]);
    await expect(listWorkouts(UID, { limit: 21 })).rejects.toMatchObject({ code: "invalid-argument" });
    await expect(listWorkouts(UID, { uid: OTHER_UID })).rejects.toMatchObject({ code: "invalid-argument" });
  });
});

describe("getExerciseProgress", () => {
  it("returns PRs and recent sessions for that exercise only", async () => {
    await saveWorkout("ai-1", "2026-12-01", { exercises: [bench, run], exerciseIds: ["bench-press", "outdoor-running"] });
    await saveWorkout("ai-other", "2026-12-02", { uid: OTHER_UID });
    await db.doc(`users/${UID}/exerciseStats/bench-press`).set({
      name: "Bench Press", totalSessions: 1,
      // 9 PM on December 1 in the user's timezone.
      records: { maxWeight: { score: 100, set: bench.sets[0], units: "kg", achievedAt: Timestamp.fromDate(new Date("2026-12-02T02:00:00Z")) } },
    });

    const progress = await getExerciseProgress(UID, { exerciseId: "bench-press" });

    expect(progress).toMatchObject({ name: "Bench Press", totalSessions: 1 });
    expect(progress.personalRecords).toEqual([
      expect.objectContaining({ type: "maxWeight", weight: 100, reps: 5, unit: "kg", date: "2026-12-01" }),
    ]);
    expect(progress.recentSessions).toHaveLength(1);
    expect(progress.recentSessions[0].entries.map(({ name }) => name)).toEqual(["Bench Press"]);
  });

  it("returns an empty result for an exercise the user has not done", async () => {
    await expect(getExerciseProgress(UID, { exerciseId: "back-squat" })).resolves.toMatchObject({
      totalSessions: 0, personalRecords: [], recentSessions: [],
    });
    await expect(getExerciseProgress(UID, { exerciseId: "../x" })).rejects.toMatchObject({ code: "invalid-argument" });
  });
});

describe("getWeeklyProgress", () => {
  it("returns the requested weeks, oldest first, with the streak and Mode Score", async () => {
    const currentWeekId = handleGetWeekId(new Date(), TIMEZONE);
    const lastWeekId = subtractWeeks(currentWeekId, 1);
    for (const weekId of [currentWeekId, lastWeekId, subtractWeeks(currentWeekId, 2)]) await saveWeek(weekId);
    await saveWeek(currentWeekId, OTHER_UID);
    await db.doc(`userStats/${UID}`).set({ currentWeekStreak: 3, bestWeekStreak: 6, modeScore: 82 });

    const progress = await getWeeklyProgress(UID, { weeks: 2 });

    expect(progress).toMatchObject({ weeklyTargetDays: 4, currentWeekStreak: 3, bestWeekStreak: 6, modeScore: 82 });
    expect(progress.weeks.map(({ weekStartDate, isCurrentWeek, activeDays }) => [weekStartDate, isCurrentWeek, activeDays]))
      .toEqual([[lastWeekId, false, 3], [currentWeekId, true, 3]]);
  });
});

describe("listTemplates", () => {
  it("returns only the user's own templates", async () => {
    await saveTemplate("ai-mine", UID);
    await saveTemplate("ai-theirs", OTHER_UID);

    const { templates } = await listTemplates(UID, {});

    expect(templates.map(({ name }) => name)).toEqual(["ai-mine"]);
    expect(templates[0].exercises[0]).toMatchObject({ exerciseId: "bench-press", sets: [{ reps: 5, weight: 100 }] });
  });
});
