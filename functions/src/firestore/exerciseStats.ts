import {
  Exercise,
  getBestRecordCandidates,
  getExerciseId,
  isRemovedSet,
  NewExerciseRecord,
  RecordCandidate,
  RecordType,
} from "@builtmode/shared";
import { ExerciseRecordHistoryEntry, ExerciseRecordSettings, ExerciseStats } from "@builtmode/shared/schemas/exerciseStats";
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

/** Keyed by session and record type, so a retried completion or a backfill rerun overwrites, never duplicates. */
export const recordHistoryRef = (uid: string, exerciseId: string, entry: ExerciseRecordHistoryEntry) =>
  exerciseStatsRef(uid, exerciseId).collection("recordHistory").doc(`${entry.sessionId}_${entry.recordType}`);

/** A record this workout set, kept so the app can chart PR progress. */
export type RecordHistoryWrite = { exerciseId: string; entry: ExerciseRecordHistoryEntry };

/** Unique exercise IDs in a workout, in order. Saved on the workout so history can query by exercise. */
export function getWorkoutExerciseIds(exercises: Exercise[]): string[] {
  const ids = exercises.map(getExerciseId).filter((id): id is string => id !== null);
  return [...new Set(ids)];
}

/** Only the settings that are present, since Firestore rejects undefined fields. */
export function getRecordSettings(stats?: ExerciseRecordSettings): ExerciseRecordSettings {
  return {
    ...(stats?.freshStartAt && { freshStartAt: stats.freshStartAt }),
    ...(stats?.removedSets?.length && { removedSets: stats.removedSets }),
  };
}

/** The exercise's sets that count toward PRs: none before a fresh start, and never removed ones. */
function getCountedSets(exercise: Exercise, workout: CompletedWorkout, settings: ExerciseRecordSettings) {
  if (settings.freshStartAt && workout.completedAt.toMillis() < settings.freshStartAt.toMillis()) return [];
  return exercise.sets.filter((set) => !isRemovedSet(settings.removedSets, workout.sessionId, set.id));
}

/** The same exercise can appear more than once in a workout; keep its best set per record type. */
function getBestCandidatesById(
  workout: CompletedWorkout,
  getSettings: (exerciseId: string) => ExerciseRecordSettings,
): Map<string, RecordCandidate[]> {
  const bestById = new Map<string, Map<RecordType, RecordCandidate>>();
  for (const exercise of workout.exercises) {
    const id = getExerciseId(exercise);
    if (!id) continue;
    const sets = getCountedSets(exercise, workout, getSettings(id));
    const best = bestById.get(id) ?? new Map<RecordType, RecordCandidate>();
    for (const candidate of getBestRecordCandidates({ ...exercise, sets })) {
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
 * `settingsById` is for rebuilding from an empty `statsById`. Otherwise the settings come from
 * the current stats.
 *
 * @return `newRecords`: records this workout beat. A first-ever set is stored but not
 *   reported, so every exercise in a user's first workout is not announced as a PR.
 *   `recordHistory`: every record this workout set, first-ever ones included.
 */
export function applyWorkoutToExerciseStats(
  statsById: Map<string, ExerciseStats>,
  workout: CompletedWorkout,
  settingsById: Map<string, ExerciseRecordSettings> = new Map(),
): { newRecords: NewExerciseRecord[]; recordHistory: RecordHistoryWrite[] } {
  const { uid, sessionId, completedAt, exercises } = workout;
  const newRecords: NewExerciseRecord[] = [];
  const recordHistory: RecordHistoryWrite[] = [];

  const getSettings = (exerciseId: string) =>
    getRecordSettings(settingsById.get(exerciseId) ?? statsById.get(exerciseId));

  for (const [exerciseId, candidates] of getBestCandidatesById(workout, getSettings)) {
    // The last instance's name and metric type describe the exercise most recently.
    const latest = [...exercises].reverse().find((exercise) => getExerciseId(exercise) === exerciseId)!;
    const current = statsById.get(exerciseId);
    const records = { ...current?.records };
    let latestRecord = current?.latestRecord;
    let beatRecord = false;

    for (const { type, score, set, units, distanceUnit } of candidates) {
      const previous = records[type];
      if (previous && score <= previous.score) continue;
      // Firestore rejects undefined fields, so add distanceUnit only when there is one.
      records[type] = { score, set, units, ...(distanceUnit && { distanceUnit }), sessionId, achievedAt: completedAt };
      recordHistory.push({ exerciseId, entry: { ...records[type]!, recordType: type } });
      if (previous) {
        // Keep the first record beaten in this workout, so one exercise shows one recent PR.
        if (!beatRecord) latestRecord = { type, achievedAt: completedAt };
        beatRecord = true;
        newRecords.push({
          exerciseId,
          name: latest.name,
          recordType: type,
          record: { score, set, units, ...(distanceUnit && { distanceUnit }) },
        });
      }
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
      // Firestore rejects undefined fields, so add latestRecord only once there is one.
      ...(latestRecord && { latestRecord }),
      ...getSettings(exerciseId),
      updatedAt: completedAt,
    });
  }

  return { newRecords, recordHistory };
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

  const { newRecords, recordHistory } = applyWorkoutToExerciseStats(statsById, workout);
  const write = () => {
    for (const [id, stats] of statsById) tx.set(exerciseStatsRef(workout.uid, id), stats);
    for (const { exerciseId, entry } of recordHistory) tx.set(recordHistoryRef(workout.uid, exerciseId, entry), entry);
  };

  return { newRecords, write };
}
