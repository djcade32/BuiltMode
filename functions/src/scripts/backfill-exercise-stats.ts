/**
 * Rebuilds every user's exercise stats (PRs and totals) from their workout history,
 * and adds `exerciseId` / `exerciseIds` to workouts saved before PR tracking.
 *
 * Safe to rerun: each user's stats are recomputed from scratch. Run it again after
 * adding a record type to RECORD_DEFINITIONS so older workouts count toward it.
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
  getWorkoutExerciseIds,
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

  const statsById = new Map<string, ExerciseStats>();
  const writer = db.bulkWriter();
  let updatedWorkouts = 0;

  for (const doc of workouts) {
    const workout = doc.data() as Workout;
    const exercises = (workout.exercises ?? []).map((exercise) =>
      withExerciseId(normalizeExerciseUnits(exercise), customIds),
    );
    applyWorkoutToExerciseStats(statsById, {
      uid,
      sessionId: doc.id,
      completedAt: workout.completedAt,
      exercises,
    });

    const needsIds = !workout.exerciseIds || workout.exercises.some((exercise) => !exercise.exerciseId);
    if (needsIds) {
      updatedWorkouts += 1;
      if (!DRY_RUN) writer.update(doc.ref, { exercises, exerciseIds: getWorkoutExerciseIds(exercises) });
    }
  }

  // Remove stats for exercises no longer in any workout, then overwrite the rest.
  const existing = await db.collection("users").doc(uid).collection("exerciseStats").get();
  const staleRefs = existing.docs.filter((doc) => !statsById.has(doc.id)).map((doc) => doc.ref);
  if (!DRY_RUN) {
    for (const ref of staleRefs) writer.delete(ref);
    for (const [id, stats] of statsById) writer.set(exerciseStatsRef(uid, id), stats);
  }
  await writer.close();

  return { workouts: workouts.length, updatedWorkouts, exercises: statsById.size, staleStats: staleRefs.length };
}

async function backfillExerciseStats() {
  console.log(`Backfilling exercise stats for ${PROJECT_ID}${DRY_RUN ? " (dry run)" : ""}`);
  let cursor: QueryDocumentSnapshot | undefined;
  const totals = { users: 0, failedUsers: 0, workouts: 0, updatedWorkouts: 0, exercises: 0, staleStats: 0 };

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
