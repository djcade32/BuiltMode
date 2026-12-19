import type { PledgeExercise, PledgeTerms, PledgeUnit } from "../types/crew.js";
import type { Exercise, ExerciseMetricType } from "../types/workout.js";
import { getSetDistanceInMeters, METERS_PER_UNIT } from "./exerciseRecords.js";

/** The units a minimum can use, by how an exercise is logged. Anything else can't have a minimum. */
export function getPledgeUnits(metricType: ExerciseMetricType): PledgeUnit[] {
  switch (metricType) {
    case "weight_reps":
    case "reps_only":
      return ["reps"];
    case "distance":
    case "weight_distance":
      return ["mi", "km", "m", "yd"];
    case "duration":
      return ["min"];
    default:
      return [];
  }
}

/** The units every one of these exercises can use. Empty when they're logged in different ways. */
export function getSharedPledgeUnits(exercises: Pick<PledgeExercise, "metricType">[]): PledgeUnit[] {
  if (exercises.length === 0) return [];
  return getPledgeUnits(exercises[0].metricType).filter((unit) =>
    exercises.every((exercise) => getPledgeUnits(exercise.metricType).includes(unit)));
}

/** How much was done across these exercises' sets, in `unit`. Sets logged another way add nothing. */
export function getPledgeAmount(exercises: Exercise[], unit: PledgeUnit): number {
  let total = 0;
  for (const exercise of exercises) {
    if (!getPledgeUnits(exercise.metricType).includes(unit)) continue;
    for (const set of exercise.sets) {
      if (unit === "reps") total += set.reps ?? 0;
      else if (unit === "min") total += (set.durationSec ?? 0) / 60;
      else total += (getSetDistanceInMeters(set, exercise) ?? 0) / METERS_PER_UNIT[unit];
    }
  }
  return total;
}

/** "Back Squat, Front Squat or Leg Press" */
export function getPledgeExerciseNames(exercises: Pick<PledgeExercise, "name">[]): string {
  const names = exercises.map((exercise) => exercise.name);
  const last = names.pop() ?? "";
  return names.length > 0 ? `${names.join(", ")} or ${last}` : last;
}

/** "at least 20 reps, 2 times a week" */
export function getPledgeGoal({ minimum, timesPerWeek }: Pick<PledgeTerms, "minimum" | "timesPerWeek">): string {
  const times = timesPerWeek === 1 ? "once a week" : `${timesPerWeek} times a week`;
  return minimum ? `at least ${minimum.amount} ${minimum.unit}, ${times}` : times;
}

/** The whole promise: "Back Squat or Front Squat, 2 times a week, for 4 weeks" */
export function getPledgeSentence(pledge: PledgeTerms): string {
  return `${getPledgeExerciseNames(pledge.exercises)}, ${getPledgeGoal(pledge)}, for ${pledge.weeks} weeks`;
}
