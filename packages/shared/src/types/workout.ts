import { firestoreTimestamp } from "./firestore.js";
import type { RecordType } from "../utils/exerciseRecords.js";
import { WeeklyTargetDays } from "./user.js";

export type ExerciseType = "strength" | "conditioning" | "cardio" | "recovery";

type WorkoutFeedStatus = "pending_publish" | "published";

export type WorkoutType = "strength" | "conditioning" | "mixed" | "skill" | "recovery" | "cardio" | "other";

export type ExerciseUnit = "mi" | "km" | "m" | "yd" | "lbs" | "kg";

export type DistanceUnit = "mi" | "km" | "m" | "yd";

export type ExerciseMetricType =
  | "weight_reps"
  | "weight_distance"
  | "reps_only"
  | "duration"
  | "distance"
  | "calories"
  | "time"
  /** Nothing to measure, such as a class or a sport. Has one set, which is only marked complete. */
  | "completion"
  | "other";

export type ExerciseSet = {
  id: string;
  reps?: number;
  weight?: number;
  weightUnit?: "lbs" | "kg";
  durationSec?: number;
  distanceMiles?: number;
  distanceUnit?: "mi" | "km" | "m" | "yd";
  calories?: number;
  timeSeconds?: number;
  completed?: boolean;
  rpe?: number;
  /**
   * How a GPS run's speed changed: 40 equal distances, each compared to the run's average, so
   * 1.1 is 10% faster. Holds no location.
   */
  paceSignature?: number[];
};

/** The reps to aim for on every set. Logged reps stay on each set. */
export type RepRange = { min: number; max: number };

export type Exercise = {
  id: string;
  /** Stable catalog ID shared by every instance of this exercise. Older workouts lack it. */
  exerciseId?: string;
  /** Two or more adjacent exercises with the same ID form a superset, in array order. */
  supersetId?: string;
  /** Configured rest between standalone sets, in seconds. */
  restSeconds?: number;
  /** Shared rest between rounds; identical on every superset member. */
  supersetRestSeconds?: number;
  name: string;
  metricType: ExerciseMetricType;
  sets: ExerciseSet[];
  /** Weight unit for weight exercises, distance unit for distance exercises, null otherwise. */
  units: ExerciseUnit | null;
  /** Only weight + distance exercises use this; their `units` holds the weight unit. */
  distanceUnit?: DistanceUnit;
  /** Only exercises that count reps use this. */
  repRange?: RepRange;
  notes?: string;
};

/** Says a workout was started from a crew's weekly workout, so finishing it marks the member done. */
export type CrewWorkoutLink = {
  crewId: string;
  weekId: string;
  /** Changes whenever the owner picks a different workout for the week. */
  pickId: string;
};

export type ActiveWorkoutDraft = {
  sessionId: string;
  uid: string;
  name?: string;
  workoutType?: WorkoutType;
  notes?: string;
  exercises: Exercise[];
  startedAtMs: number;
  status: "active" | "finishing";
  lastEditedAtMs: number;
  crewWorkout?: CrewWorkoutLink;
  /** When the user tapped Complete Workout. Kept while the save is retried, so the workout keeps its real finish. */
  finishedAtMs?: number;
  /** The workout's length at `finishedAtMs`. */
  finishedDurationSec?: number;
};

export type CompleteWorkoutRequest = {
  sessionId: string;
  workoutType?: WorkoutType;
  notes?: string;
  exercises: Exercise[];
  name?: string;
  duration: number; // seconds
  crewWorkout?: CrewWorkoutLink;
  /** When the workout ended on the phone. The server uses it only for recent finishes in the current week. */
  finishedAtMs?: number;
};

/** The parts of a completed workout anyone with its link can load. Never includes notes. */
export type SharedWorkout = {
  name: string;
  workoutType: WorkoutType;
  exercises: Exercise[];
};

export type CompleteWorkoutResponse = {
  weekId: string;
  isOfficialWeek: boolean;
  activeDaysThisWeek: number;
  weeklyTargetDays: WeeklyTargetDays;
  streakWeeks: number;
  modeScore: number | null;
  modeScoreDifference: number;
  lockedAt: string;
  localDate: string;
  photoUrl: string | null;
  sessionId: string;
  respectCount: number;
  /** PRs this workout set. */
  newRecords: NewExerciseRecord[];
} & WorkoutTimezoneFields;

export type NewExerciseRecord = {
  exerciseId: string;
  name: string;
  recordType: RecordType;
  /** The record's values for display. Missing from functions deployed before it was added. */
  record?: {
    score: number;
    set: ExerciseSet;
    units: ExerciseUnit | null;
    distanceUnit?: DistanceUnit;
  };
};

export type EditWorkoutMetadataRequest = {
  sessionId: string;
  workoutType?: WorkoutType;
  notes?: string;
};

export type EditWorkoutMetadataResponse = {
  sessionId: string;
  workoutType?: WorkoutType;
  notes?: string;
  lockedAt: string;
};

export type WorkoutTimezoneFields = {
  workoutTimezone: string;

  /**
   * Owner-timezone local date.
   * Example: "2026-06-23"
   */
  workoutLocalDate: string;

  /**
   * Owner-timezone local time.
   * Example: "03:51"
   */
  workoutLocalTime: string;

  /**
   * Full owner-timezone ISO datetime.
   * Example: "2026-06-23T03:51:02+10:00"
   */
  workoutLocalDateTimeISO: string;

  /**
   * Preformatted display date from Cloud Functions.
   * Example: "Tuesday, Jun 23"
   */
  workoutLocalDisplayDate: string;

  /**
   * Preformatted display time from Cloud Functions.
   * Example: "3:51 AM"
   */
  workoutLocalDisplayTime: string;

  /**
   * Timezone offset in minutes at completion time.
   * Example: 600 for Australia/Sydney during UTC+10.
   */
  workoutUtcOffsetMinutes: number;
};

export type PublishCompletedWorkoutToFeedResponse = {
  sessionId: string;
  feedStatus: WorkoutFeedStatus;
  alreadyPublished: boolean;
  photoUrl: string | null;
};

export type PublishableWorkoutFields = {
  feedStatus: WorkoutFeedStatus;
  feedPublishedAt: firestoreTimestamp | null;
  caption: string | null;
};

export type PublishCompletedWorkoutToFeedRequest = {
  sessionId: string;
  photoUrl?: string | null;
  caption?: string | null;
};

export type WorkoutLiveActivityState = {
  workoutId: string;
  workoutName: string;
  startedAtMs: number;

  /**
   * Effective start point for the displayed timer.
   *
   * This may differ from startedAtMs after pausing and resuming.
   */
  timerStartedAtMs: number;

  /**
   * Current elapsed workout time when this state was created.
   * Used to freeze the native timer while paused.
   */
  elapsedSeconds: number;

  exerciseName: string | null;
  setNumber: number;
  totalSets: number;

  weight?: number;
  reps?: number;
  durationSeconds?: number;
  distance?: number;
  distanceUnit?: "mi" | "km" | "m";
  units: ExerciseUnit | null;

  restEndsAtMs?: number;

  isResting: boolean;
  isPaused: boolean;
};

export type WeeklyAdherenceResult = {
  adherenceRate: number;
  completedDays: number;
  targetDays: number;
  weeksIncluded: number;
  weeks: Array<{
    weekId: string;
    completedDays: number;
    targetDays: number;
    adherenceRate: number;
  }>;
};
