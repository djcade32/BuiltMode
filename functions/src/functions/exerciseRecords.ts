import { Exercise, getExerciseId, isRemovedSet, normalizeExerciseUnits } from "@builtmode/shared";
import {
  ExerciseRecordSettings,
  ExerciseStats,
  UpdateExerciseRecordsRequest,
  UpdateExerciseRecordsResponse,
  updateExerciseRecordsRequestSchema,
} from "@builtmode/shared/schemas/exerciseStats";
import { Timestamp } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/v2/https";
import {
  applyWorkoutToExerciseStats,
  exerciseStatsRef,
  getRecordSettings,
  RecordHistoryWrite,
  recordHistoryRef,
} from "../firestore/exerciseStats.js";
import { db } from "../lib/firebaseAdmin.js";
import { assertAccountActive } from "../services/accountDeletionGuard.js";
import { Workout } from "../types/workout.js";

/** The settings after the change the user asked for. */
function getNewSettings(stats: ExerciseStats, request: UpdateExerciseRecordsRequest): ExerciseRecordSettings {
  const settings = getRecordSettings(stats);
  if (request.action === "startFresh") return { ...settings, freshStartAt: Timestamp.now() };
  if (request.action === "undoFreshStart") {
    const { freshStartAt: _, ...rest } = settings;
    return rest;
  }

  const { sessionId, setId } = request;
  const removedSets = settings.removedSets ?? [];
  // Already removed, such as when the app retries after losing the response.
  if (isRemovedSet(removedSets, sessionId, setId)) return settings;
  const isCurrentRecord = Object.values(stats.records).some(
    (record) => record.sessionId === sessionId && record.set.id === setId,
  );
  if (!isCurrentRecord) throw new HttpsError("failed-precondition", "That set isn't a current PR anymore.");
  return { ...settings, removedSets: [...removedSets, { sessionId, setId }] };
}

/**
 * Removes a mistaken PR, starts an exercise's PRs fresh from now, or undoes a fresh start.
 * PRs are then rebuilt from the user's workouts, which are never changed.
 * With `dryRun`, returns the PRs the change would leave without saving anything.
 */
export async function handleUpdateExerciseRecords(uid: string, input: unknown): Promise<UpdateExerciseRecordsResponse> {
  const parsed = updateExerciseRecordsRequestSchema.safeParse(input);
  if (!parsed.success) throw new HttpsError("invalid-argument", "Invalid exercise record change.");
  const request = parsed.data;
  const { exerciseId } = request;
  const statsRef = exerciseStatsRef(uid, exerciseId);

  // Completing a workout writes the same stats document, so the transaction reruns if one is saved meanwhile.
  return db.runTransaction(async (tx) => {
    await assertAccountActive(uid, tx);
    const statsDoc = await tx.get(statsRef);
    if (!statsDoc.exists) throw new HttpsError("not-found", "No records found for this exercise.");
    const settings = getNewSettings(statsDoc.data() as ExerciseStats, request);

    const [workouts, existingHistory] = await Promise.all([
      tx.get(
        db.collection("workouts")
          .where("uid", "==", uid)
          .where("exerciseIds", "array-contains", exerciseId)
          .orderBy("completedAt", "desc"),
      ),
      tx.get(statsRef.collection("recordHistory")),
    ]);

    const statsById = new Map<string, ExerciseStats>();
    const recordHistory: RecordHistoryWrite[] = [];
    // Records build up in completion order, oldest first.
    for (const doc of [...workouts.docs].reverse()) {
      const workout = doc.data() as Workout;
      if (workout.status === "voided") continue;
      const exercises: Exercise[] = workout.exercises
        .filter((exercise) => getExerciseId(exercise) === exerciseId)
        .map((exercise) => normalizeExerciseUnits(exercise));
      const result = applyWorkoutToExerciseStats(
        statsById,
        { uid, sessionId: doc.id, completedAt: workout.completedAt, exercises },
        new Map([[exerciseId, settings]]),
      );
      recordHistory.push(...result.recordHistory);
    }
    const stats = statsById.get(exerciseId);
    if (!stats) throw new HttpsError("not-found", "No workouts found for this exercise.");

    if (!request.dryRun) {
      const historyRefs = recordHistory.map(({ entry }) => recordHistoryRef(uid, exerciseId, entry));
      const keptPaths = new Set(historyRefs.map((ref) => ref.path));
      for (const doc of existingHistory.docs) if (!keptPaths.has(doc.ref.path)) tx.delete(doc.ref);
      tx.set(statsRef, stats);
      recordHistory.forEach(({ entry }, index) => tx.set(historyRefs[index], entry));
    }

    // Callable responses can't carry Firestore timestamps, so send only what the app displays.
    const records = Object.fromEntries(
      Object.entries(stats.records).map(([type, { score, set, units, distanceUnit }]) => [
        type, { score, set, units, ...(distanceUnit && { distanceUnit }) },
      ]),
    );
    return { records };
  });
}
