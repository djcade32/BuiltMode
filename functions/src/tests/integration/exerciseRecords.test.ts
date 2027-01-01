/// <reference types="jest" />
import { Exercise } from "@builtmode/shared/types/workout";
import { ExerciseStats } from "@builtmode/shared/schemas/exerciseStats";
import { Timestamp } from "firebase-admin/firestore";
import { applyWorkoutToExerciseStats, exerciseStatsRef, recordHistoryRef } from "../../firestore/exerciseStats.js";
import { handleUpdateExerciseRecords } from "../../functions/exerciseRecords.js";
import { db } from "../../lib/firebaseAdmin.js";

// These tests must never target production.
if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.GCLOUD_PROJECT?.startsWith("demo-")) {
  throw new Error("Exercise record tests require a demo project and Firestore emulator.");
}

const uid = "exercise-records-owner";
const other = "exercise-records-other";
const exerciseId = "bench-press";
const statsRef = exerciseStatsRef(uid, exerciseId);
const sessionIds = ["records-s1", "records-s2", "records-s3", "records-voided", "records-other"];
const day = (n: number) => Timestamp.fromMillis(Date.UTC(2026, 0, n));

const bench = (setId: string, weight: number, reps: number): Exercise => ({
  id: "row", exerciseId, name: "Bench Press", metricType: "weight_reps", units: "lbs", sets: [{ id: setId, weight, reps }],
});

const saveWorkout = (sessionId: string, owner: string, date: number, exercise: Exercise, status = "completed") =>
  db.doc(`workouts/${sessionId}`).set({
    uid: owner, sessionId, completedAt: day(date), status, exercises: [exercise], exerciseIds: [exerciseId],
  });

const readRecords = async () => ((await statsRef.get()).data() as ExerciseStats).records;
const readHistoryIds = async () => (await statsRef.collection("recordHistory").get()).docs.map((doc) => doc.id).sort();

const clean = async () => {
  await Promise.all([uid, other].flatMap((id) => [
    db.recursiveDelete(db.doc(`users/${id}`)), db.doc(`accountDeletions/${id}`).delete(),
  ]));
  await Promise.all(sessionIds.map((id) => db.doc(`workouts/${id}`).delete()));
};

/** s1: 200 × 5, s2: a typo of 2250 × 5, s3: 225 × 5, a real PR that the typo hides. */
beforeEach(async () => {
  await clean();
  await Promise.all([uid, other].map((id) => db.doc(`users/${id}`).set({ uid: id })));
  const workouts: [string, Exercise][] = [
    ["records-s1", bench("a", 200, 5)], ["records-s2", bench("typo", 2250, 5)], ["records-s3", bench("c", 225, 5)],
  ];
  const statsById = new Map<string, ExerciseStats>();
  for (const [index, [sessionId, exercise]] of workouts.entries()) {
    await saveWorkout(sessionId, uid, index + 1, exercise);
    const { recordHistory } = applyWorkoutToExerciseStats(
      statsById, { uid, sessionId, completedAt: day(index + 1), exercises: [exercise] });
    for (const { entry } of recordHistory) await recordHistoryRef(uid, exerciseId, entry).set(entry);
  }
  await statsRef.set(statsById.get(exerciseId)!);
  // Neither may ever count: a voided workout, and someone else's.
  await saveWorkout("records-voided", uid, 4, bench("v", 900, 5), "voided");
  await saveWorkout("records-other", other, 4, bench("o", 900, 5));
});
afterAll(async () => { await clean(); await db.terminate(); });

const removeTypo = { action: "removeSet", exerciseId, sessionId: "records-s2", setId: "typo" };

test("removing a typo falls back to the next best set and restores the PR it hid", async () => {
  const workoutBefore = (await db.doc("workouts/records-s2").get()).data();
  const { records } = await handleUpdateExerciseRecords(uid, removeTypo);

  expect(records).toMatchObject({ maxWeight: { set: { id: "c" } }, bestSet: { set: { id: "c" } } });
  const stats = (await statsRef.get()).data() as ExerciseStats;
  expect(stats).toMatchObject({
    totalSessions: 3,
    lastSessionId: "records-s3",
    removedSets: [{ sessionId: "records-s2", setId: "typo" }],
    latestRecord: { achievedAt: day(3) },
    records: { maxWeight: { sessionId: "records-s3" }, bestSet: { sessionId: "records-s3" } },
  });
  expect(await readHistoryIds()).toEqual([
    "records-s1_bestSet", "records-s1_maxWeight", "records-s3_bestSet", "records-s3_maxWeight",
  ]);
  expect((await db.doc("workouts/records-s2").get()).data()).toEqual(workoutBefore);
});

test("a dry run returns the new PRs without saving them", async () => {
  const before = (await statsRef.get()).data();
  const historyBefore = await readHistoryIds();
  const { records } = await handleUpdateExerciseRecords(uid, { ...removeTypo, dryRun: true });

  expect(records.maxWeight?.set.id).toBe("c");
  expect((await statsRef.get()).data()).toEqual(before);
  expect(await readHistoryIds()).toEqual(historyBefore);
});

test("retrying a removal succeeds, and a set that isn't a current PR is refused", async () => {
  await handleUpdateExerciseRecords(uid, removeTypo);
  await handleUpdateExerciseRecords(uid, removeTypo);
  expect((await statsRef.get()).get("removedSets")).toHaveLength(1);

  await expect(handleUpdateExerciseRecords(uid, { ...removeTypo, sessionId: "records-s1", setId: "a" }))
    .rejects.toMatchObject({ code: "failed-precondition" });
});

test("a fresh start clears PRs but keeps sessions, and undo brings them back without the removed set", async () => {
  await handleUpdateExerciseRecords(uid, removeTypo);
  await expect(handleUpdateExerciseRecords(uid, { action: "startFresh", exerciseId })).resolves.toEqual({ records: {} });

  const fresh = (await statsRef.get()).data() as ExerciseStats;
  expect(fresh).toMatchObject({ totalSessions: 3, records: {}, freshStartAt: expect.any(Timestamp) });
  expect(fresh.latestRecord).toBeUndefined();
  expect(await readHistoryIds()).toEqual([]);

  await handleUpdateExerciseRecords(uid, { action: "undoFreshStart", exerciseId });
  expect((await statsRef.get()).get("freshStartAt")).toBeUndefined();
  expect((await readRecords()).maxWeight?.set.id).toBe("c");
  expect(await readHistoryIds()).toHaveLength(4);
});

test("rejects other accounts, invalid requests and accounts being deleted", async () => {
  await expect(handleUpdateExerciseRecords(other, removeTypo)).rejects.toMatchObject({ code: "not-found" });
  await expect(handleUpdateExerciseRecords(uid, { action: "deleteAll", exerciseId }))
    .rejects.toMatchObject({ code: "invalid-argument" });
  await expect(handleUpdateExerciseRecords(uid, { ...removeTypo, exerciseId: "../other" }))
    .rejects.toMatchObject({ code: "invalid-argument" });
  await db.doc(`accountDeletions/${uid}`).set({ uid });
  await expect(handleUpdateExerciseRecords(uid, removeTypo)).rejects.toMatchObject({ code: "failed-precondition" });
});
