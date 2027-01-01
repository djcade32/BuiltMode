/**
 * Rebuilds every user's exercise stats (PRs, PR history and totals) from their workout history,
 * and adds `exerciseId` / `exerciseIds` to workouts saved before PR tracking.
 *
 * Safe to rerun: each user's stats are recomputed from scratch, keeping their fresh starts
 * and removed PRs. Run it again after adding a record type to RECORD_DEFINITIONS so older
 * workouts count toward it.
 * Run during low traffic: a workout completed mid-run can be overwritten for that user.
 *
 *   GCLOUD_PROJECT=<project-id> DRY_RUN=true npm run backfill:exercise-stats
 */
import { Exercise, getExerciseId, normalizeExerciseUnits, toCustomExerciseId } from "@builtmode/shared";
import { ExerciseStats } from "@builtmode/shared/schemas/exerciseStats";
import { FieldPath, QueryDocumentSnapshot } from "firebase-admin/firestore";
import {
  applyWorkoutToExerciseStats,
  exerciseStatsRef,
  getRecordSettings,
  getWorkoutExerciseIds,
  RecordHistoryWrite,
  recordHistoryRef,
} from "../firestore/exerciseStats.js";
import { db } from "../lib/firebaseAdmin.js";
import { Workout } from "../types/workout.js";

// `db` is created when this script loads, and the Admin SDK reads the project from
// GCLOUD_PROJECT at that moment. So it must be set on the command line; assigning it
// in code is too late. Requiring it means the script never guesses from local credentials.
const PROJECT_ID = process.env.GCLOUD_PROJECT;
if (!PROJECT_ID) {
  throw new Error("GCLOUD_PROJECT must be provided.");
}

const DRY_RUN = process.env.DRY_RUN === "true";
const PAGE_SIZE = 100;

const customKey = (name: string, metricType: string) =>
  JSON.stringify([metricType, name.trim().replace(/\s+/g, " ").toLowerCase()]);

/** Maps a user's saved custom exercises by name and metric type to their stable IDs. */
async function getCustomExerciseIds(uid: string): Promise<Map<string, string>> {
  const snapshot = await db.collection("users").doc(uid).collection("customExercises").get();
  return new Map(
    snapshot.docs.map((doc) => [customKey(doc.get("name"), doc.get("metricType")), toCustomExerciseId(doc.id)]),
  );
}

/** Gives legacy exercises an ID: their saved custom exercise if one matches, else the name slug. */
function withExerciseId(exercise: Exercise, customIds: Map<string, string>): Exercise {
  if (exercise.exerciseId) return exercise;
  const exerciseId = customIds.get(customKey(exercise.name, exercise.metricType)) ?? getExerciseId(exercise);
  return exerciseId ? { ...exercise, exerciseId } : exercise;
}

async function backfillUser(uid: string) {
  const customIds = await getCustomExerciseIds(uid);
  // Sorted in memory so the script needs no composite index.
  const workouts = (await db.collection("workouts").where("uid", "==", uid).get()).docs
    .filter((doc) => doc.get("status") !== "voided")
    .sort((a, b) => a.get("completedAt").toMillis() - b.get("completedAt").toMillis());

  const existing = await db.collection("users").doc(uid).collection("exerciseStats").get();
  const settingsById = new Map(existing.docs.map((doc) => [doc.id, getRecordSettings(doc.data())]));

  const statsById = new Map<string, ExerciseStats>();
  const recordHistory: RecordHistoryWrite[] = [];
  const writer = db.bulkWriter();
  let updatedWorkouts = 0;

  for (const doc of workouts) {
    const workout = doc.data() as Workout;
    const exercises = (workout.exercises ?? []).map((exercise) =>
      withExerciseId(normalizeExerciseUnits(exercise), customIds),
    );
    const result = applyWorkoutToExerciseStats(statsById, {
      uid,
      sessionId: doc.id,
      completedAt: workout.completedAt,
      exercises,
    }, settingsById);
    recordHistory.push(...result.recordHistory);

    const needsIds = !workout.exerciseIds || workout.exercises.some((exercise) => !exercise.exerciseId);
    if (needsIds) {
      updatedWorkouts += 1;
      if (!DRY_RUN) writer.update(doc.ref, { exercises, exerciseIds: getWorkoutExerciseIds(exercises) });
    }
  }

  // Remove stats for exercises no longer in any workout, then overwrite the rest.
  const staleRefs = existing.docs.filter((doc) => !statsById.has(doc.id)).map((doc) => doc.ref);

  // Remove history entries this replay did not produce again (for example, from a
  // record type's scoring changing), including all history under stale stats docs.
  const historyRefs = recordHistory.map(({ exerciseId, entry }) => recordHistoryRef(uid, exerciseId, entry));
  const expectedPaths = new Set(historyRefs.map((ref) => ref.path));
  const existingHistory = await Promise.all(existing.docs.map((doc) => doc.ref.collection("recordHistory").get()));
  const staleHistoryRefs = existingHistory
    .flatMap((snapshot) => snapshot.docs)
    .filter((doc) => !expectedPaths.has(doc.ref.path))
    .map((doc) => doc.ref);

  if (!DRY_RUN) {
    for (const ref of [...staleHistoryRefs, ...staleRefs]) writer.delete(ref);
    for (const [id, stats] of statsById) writer.set(exerciseStatsRef(uid, id), stats);
    recordHistory.forEach(({ entry }, index) => writer.set(historyRefs[index], entry));
  }
  await writer.close();

  return {
    workouts: workouts.length,
    updatedWorkouts,
    exercises: statsById.size,
    staleStats: staleRefs.length,
    historyEntries: recordHistory.length,
    staleHistory: staleHistoryRefs.length,
  };
}

async function backfillExerciseStats() {
  console.log(`Backfilling exercise stats for ${PROJECT_ID}${DRY_RUN ? " (dry run)" : ""}`);
  let cursor: QueryDocumentSnapshot | undefined;
  const totals = {
    users: 0,
    failedUsers: 0,
    workouts: 0,
    updatedWorkouts: 0,
    exercises: 0,
    staleStats: 0,
    historyEntries: 0,
    staleHistory: 0,
  };

  while (true) {
    let query = db.collection("users").orderBy(FieldPath.documentId()).limit(PAGE_SIZE);
    if (cursor) query = query.startAfter(cursor);
    const page = await query.get();
    if (page.empty) break;

    for (const user of page.docs) {
      try {
        const result = await backfillUser(user.id);
        totals.users += 1;
        totals.workouts += result.workouts;
        totals.updatedWorkouts += result.updatedWorkouts;
        totals.exercises += result.exercises;
        totals.staleStats += result.staleStats;
        totals.historyEntries += result.historyEntries;
        totals.staleHistory += result.staleHistory;
      } catch (error) {
        // One bad workout should not stop the migration; rerun after fixing it.
        totals.failedUsers += 1;
        console.error("Exercise stats backfill failed for user", { uid: user.id, error });
      }
    }

    console.log("Exercise stats page completed", { dryRun: DRY_RUN, ...totals });
    cursor = page.docs[page.docs.length - 1];
  }

  console.log("Exercise stats backfill completed", { dryRun: DRY_RUN, ...totals });
}

backfillExerciseStats()
  .then(() => process.exit(0))
  .catch((error: unknown) => {
    console.error("Exercise stats backfill failed", error);
    process.exit(1);
  });
