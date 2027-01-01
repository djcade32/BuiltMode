import type { DistanceUnit, ExerciseMetricType, ExerciseSet, ExerciseUnit, RepRange } from "../types/workout.js";

type ExerciseUnits = { units: ExerciseUnit | null; distanceUnit?: DistanceUnit };

/** The units a newly added exercise starts with, or that an exercise switches to on a metric change. */
export function getDefaultUnits(metricType: ExerciseMetricType): ExerciseUnits {
  switch (metricType) {
    case "weight_reps":
      return { units: "lbs" };
    case "weight_distance":
      return { units: "lbs", distanceUnit: "yd" };
    case "distance":
      return { units: "mi" };
    default:
      return { units: null };
  }
}

/** True when each set of the exercise records reps, so it can have a rep range. */
export function countsReps(metricType: ExerciseMetricType): boolean {
  return metricType === "weight_reps" || metricType === "reps_only";
}

/** Switches an exercise to another metric with that metric's default units. Callers reset the sets. */
export function withMetricType<
  T extends { metricType: ExerciseMetricType; distanceUnit?: DistanceUnit; repRange?: RepRange },
>(
  exercise: T,
  metricType: ExerciseMetricType,
): T & ExerciseUnits {
  // Drop the old distance unit so only weight + distance exercises ever carry one.
  const { distanceUnit: _distanceUnit, repRange, ...rest } = exercise;
  return {
    ...(rest as T),
    ...(repRange && countsReps(metricType) && { repRange }),
    metricType,
    ...getDefaultUnits(metricType),
  };
}

const DISTANCE_UNITS: readonly ExerciseUnit[] = ["mi", "km", "m", "yd"];

/** Applies a unit picked in the unit sheet. Weight + distance keeps its distance unit apart from `units`. */
export function withExerciseUnit<T extends { metricType: ExerciseMetricType }>(exercise: T, unit: ExerciseUnit): T {
  if (exercise.metricType === "weight_distance" && DISTANCE_UNITS.includes(unit)) {
    return { ...exercise, distanceUnit: unit as DistanceUnit };
  }
  return { ...exercise, units: unit };
}

// Older workouts predate exercise-level units. Preserve explicit values (even
// null) and infer only missing units without converting any recorded numbers.
export function normalizeExerciseUnits<T extends {
  metricType: ExerciseMetricType;
  units?: ExerciseUnit | null;
  distanceUnit?: DistanceUnit;
  sets: ExerciseSet[];
}>(exercise: T): T & { units: ExerciseUnit | null } {
  const defaults = getDefaultUnits(exercise.metricType);
  // weight_distance is newer than exercise-level units, so it only ever needs the default.
  const withDistanceUnit = exercise.metricType === "weight_distance" && !exercise.distanceUnit
    ? { ...exercise, distanceUnit: defaults.distanceUnit }
    : exercise;

  if (withDistanceUnit.units !== undefined) return { ...withDistanceUnit, units: withDistanceUnit.units };
  const field = exercise.metricType === "weight_reps" ? "weightUnit"
    : exercise.metricType === "distance" ? "distanceUnit" : null;
  const recorded = new Set(field ? exercise.sets.map((set) => set[field]).filter((unit) => unit !== undefined) : []);
  const units = recorded.size === 1 ? [...recorded][0]!
    : recorded.size > 1 ? null
    : defaults.units;
  return { ...withDistanceUnit, units };
}
