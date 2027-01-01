import type { DistanceUnit, Exercise, ExerciseMetricType, ExerciseSet, ExerciseUnit } from "../types/workout.js";

/** Built-in IDs are lowercase slugs ("bench-press"); custom exercises use "custom:" plus their saved hash. */
export const EXERCISE_ID_PATTERN = /^(?:[a-z0-9]+(?:-[a-z0-9]+)*|custom:[a-f0-9]{64})$/;

export const toCustomExerciseId = (savedExerciseId: string) => `custom:${savedExerciseId}`;

/** "Farmer’s Carry" -> "farmers-carry". Built-in IDs were generated this way. */
export function toExerciseSlug(name: string): string {
  return name
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/**
 * The key PRs and history are stored under. Workouts saved before exercise IDs
 * existed fall back to a slug of the name, which matches the built-in catalog ID.
 * Returns null when there is nothing usable to key on (e.g. an all-emoji name).
 */
export function getExerciseId(exercise: Pick<Exercise, "name" | "exerciseId">): string | null {
  return exercise.exerciseId ?? (toExerciseSlug(exercise.name) || null);
}

/** Whether the user removed this set from their PRs. */
export function isRemovedSet(
  removedSets: { sessionId: string; setId: string }[] | undefined,
  sessionId: string,
  setId: string,
): boolean {
  return !!removedSets?.some((removed) => removed.sessionId === sessionId && removed.setId === setId);
}

export type RecordType = "maxWeight" | "bestSet" | "maxReps" | "longestDuration" | "longestDistance";

type RecordDefinition = {
  type: RecordType;
  appliesTo: ExerciseMetricType[];
  /**
   * A comparable score for one set, where higher is better. Weights are in kg and
   * distances in meters so mixed units compare fairly. Null when the set lacks the values.
   */
  score: (set: ExerciseSet, units: RecordUnits) => number | null;
};

/** The exercise's units when the set was logged. `distanceUnit` is only set for weight + distance. */
type RecordUnits = Pick<Exercise, "metricType" | "units" | "distanceUnit">;

const KG_PER_LB = 0.45359237;
export const METERS_PER_UNIT: Record<DistanceUnit, number> = { mi: 1609.344, km: 1000, m: 1, yd: 0.9144 };

/** A set counts only when every value its metric logs is filled in. */
function hasRequiredValues(set: ExerciseSet, metricType: ExerciseMetricType): boolean {
  return metricType === "weight_distance" ? !!set.weight && !!set.distanceMiles : !!set.weight && !!set.reps;
}

function weightInKg(set: ExerciseSet, { metricType, units }: RecordUnits): number | null {
  if (!hasRequiredValues(set, metricType)) return null;
  const unit = units ?? set.weightUnit ?? "lbs";
  return unit === "kg" ? set.weight! : set.weight! * KG_PER_LB;
}

/** How far the set went, in meters. Null when no distance was logged. */
export function getSetDistanceInMeters(set: ExerciseSet, { metricType, units, distanceUnit }: RecordUnits): number | null {
  if (!set.distanceMiles) return null;
  // Weight + distance keeps its weight unit in `units`, so its distance unit lives apart.
  const unit = metricType === "weight_distance" ? (distanceUnit ?? "yd") : (units ?? set.distanceUnit ?? "mi");
  return set.distanceMiles * (METERS_PER_UNIT[unit as DistanceUnit] ?? 1);
}

/** The distance a record is scored by. Weight + distance needs both values. */
function distanceInMeters(set: ExerciseSet, units: RecordUnits): number | null {
  if (units.metricType === "weight_distance" && !set.weight) return null;
  return getSetDistanceInMeters(set, units);
}

/** Epley formula. A single rep is already a true 1RM. */
export function estimateOneRepMax(weight: number, reps: number): number {
  return reps === 1 ? weight : weight * (1 + reps / 30);
}

/** To track a new metric, add an entry here and run the exercise stats backfill. */
export const RECORD_DEFINITIONS: RecordDefinition[] = [
  {
    type: "maxWeight",
    appliesTo: ["weight_reps", "weight_distance"],
    score: (set, units) => weightInKg(set, units),
  },
  {
    type: "bestSet",
    appliesTo: ["weight_reps"],
    score: (set, units) => {
      const kg = weightInKg(set, units);
      return kg === null ? null : estimateOneRepMax(kg, set.reps!);
    },
  },
  {
    type: "maxReps",
    appliesTo: ["reps_only"],
    score: (set) => set.reps || null,
  },
  {
    type: "longestDuration",
    appliesTo: ["duration"],
    score: (set) => set.durationSec || null,
  },
  {
    type: "longestDistance",
    appliesTo: ["distance", "weight_distance"],
    score: (set, units) => distanceInMeters(set, units),
  },
];

export type RecordCandidate = {
  type: RecordType;
  score: number;
  set: ExerciseSet;
  units: ExerciseUnit | null;
  distanceUnit?: DistanceUnit;
};

/** The best set for every record type that applies to this exercise. Earlier sets win ties. */
export function getBestRecordCandidates(
  exercise: Pick<Exercise, "metricType" | "units" | "distanceUnit" | "sets">,
): RecordCandidate[] {
  const candidates: RecordCandidate[] = [];
  for (const definition of RECORD_DEFINITIONS) {
    if (!definition.appliesTo.includes(exercise.metricType)) continue;
    let best: RecordCandidate | null = null;
    for (const set of exercise.sets) {
      const score = definition.score(set, exercise);
      if (score !== null && (!best || score > best.score)) {
        best = { type: definition.type, score, set, units: exercise.units };
        if (exercise.metricType === "weight_distance") best.distanceUnit = exercise.distanceUnit ?? "yd";
      }
    }
    if (best) candidates.push(best);
  }
  return candidates;
}
