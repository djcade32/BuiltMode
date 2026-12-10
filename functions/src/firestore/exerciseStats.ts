import {
  Exercise,
  getBestRecordCandidates,
  getExerciseId,
  NewExerciseRecord,
  RecordCandidate,
  RecordType,
} from "@builtmode/shared";
import { ExerciseStats } from "@builtmode/shared/schemas/exerciseStats";
import { Timestamp, Transaction } from "firebase-admin/firestore";
import { db } from "../lib/firebaseAdmin.js";

type CompletedWorkout = {
  uid: string;
  sessionId: string;
  completedAt: Timestamp;
  exercises: Exercise[];
};

export const exerciseStatsRef = (uid: string, exerciseId: string) =>
  db.collection("users").doc(uid).collection("exerciseStats").doc(exerciseId);

/** Unique exercise IDs in a workout, in order. Saved on the workout so history can query by exercise. */
export function getWorkoutExerciseIds(exercises: Exercise[]): string[] {
  const ids = exercises.map(getExerciseId).filter((id): id is string => id !== null);
  return [...new Set(ids)];
}

/** The same exercise can appear more than once in a workout; keep its best set per record type. */
function getBestCandidatesById(exercises: Exercise[]): Map<string, RecordCandidate[]> {
  const bestById = new Map<string, Map<RecordType, RecordCandidate>>();
  for (const exercise of exercises) {
    const id = getExerciseId(exercise);
    if (!id) continue;
    const best = bestById.get(id) ?? new Map<RecordType, RecordCandidate>();
    for (const candidate of getBestRecordCandidates(exercise)) {
      const current = best.get(candidate.type);
      if (!current || candidate.score > current.score) best.set(candidate.type, candidate);
    }
    bestById.set(id, best);
  }
  return new Map([...bestById].map(([id, best]) => [id, [...best.values()]]));
}

/**
 * Folds one completed workout into `statsById`, updating it in place.
 * Pure (no Firestore calls) so workout completion and the backfill share it.
 * Workouts must be applied in completion order.
 *
 * @return Records this workout beat. A first-ever set is stored but not reported,
 *   so every exercise in a user's first workout is not announced as a PR.
 */
export function applyWorkoutToExerciseStats(
  statsById: Map<string, ExerciseStats>,
  workout: CompletedWorkout,
): NewExerciseRecord[] {
  const { uid, sessionId, completedAt, exercises } = workout;
  const newRecords: NewExerciseRecord[] = [];

  for (const [exerciseId, candidates] of getBestCandidatesById(exercises)) {
    // The last instance's name and metric type describe the exercise most recently.
    const latest = [...exercises].reverse().find((exercise) => getExerciseId(exercise) === exerciseId)!;
    const current = statsById.get(exerciseId);
    const records = { ...current?.records };

    for (const { type, score, set, units, distanceUnit } of candidates) {
      const previous = records[type];
      if (previous && score <= previous.score) continue;
      // Firestore rejects undefined fields, so add distanceUnit only when there is one.
      records[type] = { score, set, units, ...(distanceUnit && { distanceUnit }), sessionId, achievedAt: completedAt };
      if (previous) newRecords.push({ exerciseId, name: latest.name, recordType: type });
    }

    statsById.set(exerciseId, {
      uid,
      exerciseId,
      name: latest.name,
      // The request schema already rejects the hand-written type's extra "other" value.
      metricType: latest.metricType as ExerciseStats["metricType"],
      totalSessions: (current?.totalSessions ?? 0) + 1,
      lastSessionId: sessionId,
      lastPerformedAt: completedAt,
      records,
      updatedAt: completedAt,
    });
  }

  return newRecords;
}

/**
 * Reads the stats for every exercise in a completing workout. Call before any
 * transaction writes, then call `write` with the other writes.
 */
export async function prepareExerciseStats(tx: Transaction, workout: CompletedWorkout) {
  const exerciseIds = getWorkoutExerciseIds(workout.exercises);
  const refs = exerciseIds.map((id) => exerciseStatsRef(workout.uid, id));
  const snapshots = refs.length > 0 ? await tx.getAll(...refs) : [];

  const statsById = new Map<string, ExerciseStats>();
  for (const snapshot of snapshots) {
    if (snapshot.exists) statsById.set(snapshot.id, snapshot.data() as ExerciseStats);
  }

  const newRecords = applyWorkoutToExerciseStats(statsById, workout);
  const write = () => {
    for (const [id, stats] of statsById) tx.set(exerciseStatsRef(workout.uid, id), stats);
  };

  return { newRecords, write };
}
