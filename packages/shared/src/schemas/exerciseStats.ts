import { z } from "zod";
import { EXERCISE_ID_PATTERN, type RecordType } from "../utils/exerciseRecords.js";
import { firestoreTimestampSchema } from "./firestore.js";
import {
  distanceUnitSchema,
  exerciseMetricTypeSchema,
  exerciseSetSchema,
  recordTypeSchema,
  unitsSchema,
} from "./workout.js";

export const exerciseRecordSchema = z.object({
  /** Comparable value (kg, meters, seconds, reps, or estimated 1RM in kg). Display `set` instead. */
  score: z.number(),
  /** The set exactly as logged, in `units`. */
  set: exerciseSetSchema,
  units: unitsSchema.nullable(),
  /** Set only for weight + distance exercises, whose `units` holds the weight unit. */
  distanceUnit: distanceUnitSchema.optional(),
  sessionId: z.string().min(1),
  achievedAt: firestoreTimestampSchema,
});

/** Choices the user made about which sets count toward an exercise's PRs. Kept when stats are rebuilt. */
export const exerciseRecordSettingsSchema = z.object({
  /** PRs count only workouts completed from this time on. */
  freshStartAt: firestoreTimestampSchema.optional(),
  /** Sets the user removed as mistakes. Set IDs can repeat between workouts, so both IDs are needed. */
  removedSets: z.array(z.object({ sessionId: z.string().min(1), setId: z.string().min(1) })).optional(),
});

/** Stored at users/{uid}/exerciseStats/{exerciseId}. Written only by Cloud Functions. */
export const exerciseStatsSchema = z.object({
  uid: z.string().min(1),
  exerciseId: z.string().min(1),
  /** Name and metric type from the most recent workout, for display. */
  name: z.string().min(1),
  metricType: exerciseMetricTypeSchema,
  totalSessions: z.number().int().nonnegative(),
  lastSessionId: z.string().min(1),
  lastPerformedAt: firestoreTimestampSchema,
  records: z.partialRecord(recordTypeSchema, exerciseRecordSchema),
  /**
   * The most recent record a workout beat, for "Recent PRs". Missing until one is beaten:
   * an exercise's first-ever sets are stored as records but are not PRs.
   */
  latestRecord: z.object({ type: recordTypeSchema, achievedAt: firestoreTimestampSchema }).optional(),
  updatedAt: firestoreTimestampSchema,
}).extend(exerciseRecordSettingsSchema.shape);

/**
 * One PR, kept after it is beaten so the app can chart progress. Stored at
 * users/{uid}/exerciseStats/{exerciseId}/recordHistory/{sessionId}_{recordType}.
 * Written only by Cloud Functions, including an exercise's first-ever record.
 */
export const exerciseRecordHistoryEntrySchema = exerciseRecordSchema.extend({
  recordType: recordTypeSchema,
});

const updateExerciseRecordsBase = z.object({
  exerciseId: z.string().max(200).regex(EXERCISE_ID_PATTERN),
  /** Returns the PRs the change would leave, without saving it. */
  dryRun: z.boolean().optional(),
});

export const updateExerciseRecordsRequestSchema = z.discriminatedUnion("action", [
  updateExerciseRecordsBase.extend({
    action: z.literal("removeSet"),
    sessionId: z.string().min(1).max(200),
    setId: z.string().min(1).max(200),
  }).strict(),
  updateExerciseRecordsBase.extend({ action: z.literal("startFresh") }).strict(),
  updateExerciseRecordsBase.extend({ action: z.literal("undoFreshStart") }).strict(),
]);

export type UpdateExerciseRecordsRequest = z.infer<typeof updateExerciseRecordsRequestSchema>;
export type UpdateExerciseRecordsResponse = {
  /** The exercise's PRs after the change. */
  records: Partial<Record<RecordType, Pick<ExerciseRecord, "score" | "set" | "units" | "distanceUnit">>>;
};
export type ExerciseRecordSettings = z.infer<typeof exerciseRecordSettingsSchema>;
export type ExerciseRecord = z.infer<typeof exerciseRecordSchema>;
export type ExerciseRecordHistoryEntry = z.infer<typeof exerciseRecordHistoryEntrySchema>;
export type ExerciseStats = z.infer<typeof exerciseStatsSchema>;
