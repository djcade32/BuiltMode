import { z } from "zod";
import { EXERCISE_ID_PATTERN } from "../utils/exerciseRecords.js";
import { normalizeExerciseUnits } from "../utils/exerciseUnits.js";
import { getSupersetValidationIssues } from "../utils/supersets.js";
import { firestoreTimestampSchema } from "./firestore.js";
import { homeTimezoneSchema } from "./user.js";

export const exerciseTypeSchema = z.enum(["strength", "conditioning", "cardio", "recovery"]);

export const WorkoutFeedStatusSchema = z.enum(["pending_publish", "published"]);

export const workoutTypeSchema = z.enum([
  "strength",
  "conditioning",
  "mixed",
  "skill",
  "recovery",
  "cardio",
  "other",
]);

export const exerciseMetricTypeSchema = z.enum([
  "weight_reps",
  "weight_distance",
  "reps_only",
  "duration",
  "distance",
  "calories",
  "time",
  "completion",
]);

export const recordTypeSchema = z.enum(["maxWeight", "bestSet", "maxReps", "longestDuration", "longestDistance"]);

export const weightUnitSchema = z.enum(["lbs", "kg"]);

export const distanceUnitSchema = z.enum(["mi", "km", "m", "yd"]);

export const unitsSchema = z.enum(["mi", "km", "m", "yd", "lbs", "kg"]);

const workoutLocalDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Expected date format YYYY-MM-DD");

const workoutLocalTimeSchema = z.string().regex(/^\d{2}:\d{2}$/, "Expected time format HH:mm");

export const workoutTimezoneFieldsSchema = z.object({
  workoutTimezone: homeTimezoneSchema,
  workoutLocalDate: workoutLocalDateSchema,
  workoutLocalTime: workoutLocalTimeSchema,
  workoutLocalDateTimeISO: z.string().min(1),
  workoutLocalDisplayDate: z.string().min(1),
  workoutLocalDisplayTime: z.string().min(1),
  workoutUtcOffsetMinutes: z.number().int().min(-840).max(840),
});

export const exerciseSetSchema = z.object({
  id: z.string().min(1),
  reps: z.number().int().nonnegative().optional(),
  weight: z.number().nonnegative().optional(),
  weightUnit: weightUnitSchema.optional(),
  durationSec: z.number().int().nonnegative().optional(),
  distanceMiles: z.number().nonnegative().optional(),
  distanceUnit: distanceUnitSchema.optional(),
  calories: z.number().nonnegative().optional(),
  timeSeconds: z.number().nonnegative().optional(),
  completed: z.boolean().optional(),
  rpe: z.number().min(1).max(10).optional(),
  paceSignature: z.array(z.number().positive()).max(40).optional(),
});

/** A PR set by the workout being completed, so the app can celebrate it. */
export const newExerciseRecordSchema = z.object({
  exerciseId: z.string().min(1),
  name: z.string().min(1),
  recordType: recordTypeSchema,
  /**
   * The record's values for display. Optional because functions deployed before it was
   * added don't send it.
   */
  record: z
    .object({
      score: z.number(),
      set: exerciseSetSchema,
      units: unitsSchema.nullable(),
      distanceUnit: distanceUnitSchema.optional(),
    })
    .optional(),
});

export const repRangeSchema = z
  .object({ min: z.number().int().min(1).max(100), max: z.number().int().min(1).max(100) })
  .refine(({ min, max }) => min <= max, "The lowest reps cannot be above the highest.");

export const exerciseSchema = z
  .object({
    id: z.string().min(1),
    exerciseId: z.string().regex(EXERCISE_ID_PATTERN).optional(),
    supersetId: z.string().trim().min(1).optional(),
    restSeconds: z.number().int().positive().optional(),
    supersetRestSeconds: z.number().int().positive().optional(),
    name: z.string().min(1),
    metricType: exerciseMetricTypeSchema,
    sets: z.array(exerciseSetSchema),
    units: unitsSchema.nullable().optional(),
    distanceUnit: distanceUnitSchema.optional(),
    repRange: repRangeSchema.optional(),
    notes: z.string().trim().max(500).optional(),
  })
  .transform(normalizeExerciseUnits);

export const workoutExercisesSchema = z.array(exerciseSchema).superRefine((exercises, ctx) => {
  for (const issue of getSupersetValidationIssues(exercises)) {
    ctx.addIssue({ code: "custom", path: [issue.exerciseIndex, "supersetId"], message: issue.message });
  }
});

export const crewWorkoutLinkSchema = z.object({
  crewId: z.string().min(1).max(128).regex(/^[A-Za-z0-9_-]+$/),
  weekId: workoutLocalDateSchema,
  pickId: z.string().min(1).max(128),
});

export const activeWorkoutDraftSchema = z.object({
  sessionId: z.string().min(1),
  uid: z.string().min(1),
  name: z.string().trim().max(100).optional(),
  workoutType: workoutTypeSchema.optional(),
  notes: z.string().trim().max(1000).optional(),
  exercises: workoutExercisesSchema,
  startedAtMs: z.number().int().nonnegative(),
  status: z.enum(["active", "finishing"]),
  lastEditedAtMs: z.number().int().nonnegative(),
  crewWorkout: crewWorkoutLinkSchema.optional(),
  finishedAtMs: z.number().int().nonnegative().optional(),
  finishedDurationSec: z.number().int().nonnegative().optional(),
});

export const completeWorkoutRequestSchema = z.object({
  sessionId: z.string().min(1),
  workoutType: workoutTypeSchema.optional(),
  notes: z.string().trim().max(1000).optional(),
  exercises: workoutExercisesSchema,
  name: z.string().trim().max(100).optional(),
  duration: z.number().int().nonnegative(),
  crewWorkout: crewWorkoutLinkSchema.optional(),
  finishedAtMs: z.number().int().nonnegative().optional(),
});

export const completeWorkoutResponseSchema = z
  .object({
    sessionId: z.string().min(1),
    weekId: z.string().min(1),
    isOfficialWeek: z.boolean(),
    activeDaysThisWeek: z.number().int().nonnegative(),
    weeklyTargetDays: z.number().int().min(2).max(7),
    streakWeeks: z.number().int().nonnegative(),
    modeScore: z.number().min(0).max(100).nullable(),
    modeScoreDifference: z.number().min(-100).max(100),
    lockedAt: z.string().min(1),
    localDate: z.string().min(1),
    photoUrl: z.string().url().max(500).nullable(),
    respectCount: z.number().int().nonnegative(),
    newRecords: z.array(newExerciseRecordSchema),
  })
  .merge(workoutTimezoneFieldsSchema);

export const editWorkoutMetadataRequestSchema = z.object({
  sessionId: z.string().min(1),
  workoutType: workoutTypeSchema.optional(),
  notes: z.string().trim().max(1000).optional(),
});

export const editWorkoutMetadataResponseSchema = z.object({
  sessionId: z.string().min(1),
  workoutType: workoutTypeSchema.optional(),
  notes: z.string().trim().max(1000).optional(),
  lockedAt: z.string().min(1),
});

export const PublishableWorkoutFieldsSchema = z.object({
  feedStatus: WorkoutFeedStatusSchema,
  feedPublishedAt: firestoreTimestampSchema.nullable(),
  caption: z.string().trim().max(220).nullable(),
});

export const PublishCompletedWorkoutToFeedRequestSchema = z.object({
  sessionId: z.string().trim().min(1, "sessionId is required"),
  photoUrl: z.string().trim().url().nullable().optional(),
  caption: z.string().trim().max(220).nullable().optional(),
});

export const PublishCompletedWorkoutToFeedResponseSchema = z.object({
  sessionId: z.string().trim().min(1),
  feedStatus: WorkoutFeedStatusSchema,
  alreadyPublished: z.boolean(),
  photoUrl: z.string().trim().url().nullable(),
});

/** The session ID comes from a public link, so it is limited to the characters our IDs use. */
export const getSharedWorkoutRequestSchema = z.object({
  sessionId: z.string().regex(/^[A-Za-z0-9_-]{1,128}$/),
});

export type ExerciseType = z.infer<typeof exerciseTypeSchema>;
export type WorkoutType = z.infer<typeof workoutTypeSchema>;
export type ExerciseMetricType = z.infer<typeof exerciseMetricTypeSchema>;
export type ExerciseSet = z.infer<typeof exerciseSetSchema>;
export type Exercise = z.infer<typeof exerciseSchema>;
export type ActiveWorkoutDraft = z.infer<typeof activeWorkoutDraftSchema>;
export type CompleteWorkoutRequest = z.infer<typeof completeWorkoutRequestSchema>;
export type NewExerciseRecord = z.infer<typeof newExerciseRecordSchema>;
export type CompleteWorkoutResponse = z.infer<typeof completeWorkoutResponseSchema>;
export type EditWorkoutMetadataRequest = z.infer<typeof editWorkoutMetadataRequestSchema>;
export type EditWorkoutMetadataResponse = z.infer<typeof editWorkoutMetadataResponseSchema>;
export type WorkoutFeedStatus = z.infer<typeof WorkoutFeedStatusSchema>;
export type PublishableWorkoutFields = z.infer<typeof PublishableWorkoutFieldsSchema>;

export type PublishCompletedWorkoutToFeedRequest = z.infer<typeof PublishCompletedWorkoutToFeedRequestSchema>;
export type PublishCompletedWorkoutToFeedResponse = z.infer<typeof PublishCompletedWorkoutToFeedResponseSchema>;
