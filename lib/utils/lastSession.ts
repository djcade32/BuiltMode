import type { Workout } from "@/functions/src/types/workout";
import { formatRecordSet, formatShortDate } from "@/lib/utils/exerciseRecordDisplay";
import { formatTimeInput } from "@/lib/utils/time";
import type { Exercise, ExerciseMetricType, ExerciseSet } from "@/packages/shared/src/types/workout";
import { getExerciseId, normalizeExerciseUnits } from "@builtmode/shared";

/** The values the user enters for each metric. Metrics left out have nothing to show or fill in. */
const ENTERED_FIELDS: Partial<Record<ExerciseMetricType, ("weight" | "reps" | "distanceMiles" | "durationSec")[]>> = {
  weight_reps: ["weight", "reps"],
  weight_distance: ["weight", "distanceMiles"],
  reps_only: ["reps"],
  distance: ["distanceMiles"],
  duration: ["durationSec"],
};

/** What the user did on one set the last time they logged the exercise. */
export type LastSet = {
  /** "Dec 19". */
  date: string;
  /** "185 lbs × 8". */
  summary: string;
  /** "185 × 8", for under a heading that names the units. Keeps the units when they differ from today's. */
  shortSummary: string;
  /** The values to copy into today's set, or null when the units differ. */
  values: Partial<ExerciseSet> | null;
};

/** The day the workout was done where the user was, not where they are now. */
function getWorkoutDate({ workoutLocalDate, completedAt }: Workout): Date {
  const [year, month, day] = (workoutLocalDate ?? "").split("-").map(Number);
  return year ? new Date(year, month - 1, day) : new Date(completedAt.seconds * 1000);
}

/**
 * Finds the matching set from the latest workout that logged this exercise with the same metric.
 * `workouts` must be newest first. Null when there is no such workout, or it had fewer sets.
 */
export function getLastSet(workouts: Workout[], exercise: Exercise, setIndex: number): LastSet | null {
  const fields = ENTERED_FIELDS[exercise.metricType];
  if (!fields) return null;

  const exerciseId = getExerciseId(exercise);
  for (const workout of workouts) {
    const match = workout.exercises.find(
      (item) => getExerciseId(item) === exerciseId && item.metricType === exercise.metricType && item.sets.length > 0,
    );
    if (!match) continue;

    const set = match.sets[setIndex];
    if (!set) return null;

    const last = normalizeExerciseUnits(match);
    const current = normalizeExerciseUnits(exercise);
    // The formatter also takes a PR score, which the summary doesn't use.
    const summary = formatRecordSet({ score: 0, set, units: last.units, distanceUnit: last.distanceUnit });
    if (!summary) return null;

    const hasSameUnits = last.units === current.units && last.distanceUnit === current.distanceUnit;
    const numbers = fields.map((field) => (field === "durationSec" ? formatTimeInput(set[field] ?? 0) : (set[field] ?? 0)));
    return {
      date: formatShortDate(getWorkoutDate(workout)),
      summary,
      shortSummary: hasSameUnits ? numbers.join(" × ") : summary,
      values: hasSameUnits ? Object.fromEntries(fields.map((field) => [field, set[field] ?? 0])) : null,
    };
  }
  return null;
}

/** False when the numbers can't be copied into today's set, or it already has them. */
export function canUseLastSet({ values }: LastSet, set: ExerciseSet): boolean {
  if (!values) return false;
  return (Object.keys(values) as (keyof ExerciseSet)[]).some((field) => (set[field] ?? 0) !== values[field]);
}
