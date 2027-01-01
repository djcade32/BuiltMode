import { formatRepRange } from "@/lib/utils/repRange";
import { formatTimeInput } from "@/lib/utils/time";
import type { Exercise, ExerciseSet } from "@builtmode/shared";

/** What one set asks for, such as "20 reps" or "400 m", or null when nothing was filled in. */
function getSetTarget(exercise: Exercise, set: ExerciseSet): string | null {
  switch (exercise.metricType) {
    case "distance":
      return set.distanceMiles ? `${set.distanceMiles} ${exercise.units ?? "mi"}` : null;
    case "weight_distance":
      return set.distanceMiles ? `${set.distanceMiles} ${exercise.distanceUnit ?? "yd"}` : null;
    case "duration":
      return set.durationSec ? formatTimeInput(set.durationSec) : null;
    case "calories":
      return set.calories ? `${set.calories} cal` : null;
    default:
      if (exercise.repRange) return `${formatRepRange(exercise.repRange)} reps`;
      return set.reps ? `${set.reps} ${set.reps === 1 ? "rep" : "reps"}` : null;
  }
}

/** "5 × 20 reps" when every set is the same, otherwise just "5 sets". */
export function getExerciseTarget(exercise: Exercise): string {
  if (exercise.metricType === "completion") return "Completion only";
  const count = exercise.sets.length;
  const targets = new Set(exercise.sets.map((set) => getSetTarget(exercise, set)));
  const [target] = targets;
  if (targets.size === 1 && target) return `${count} × ${target}`;
  return `${count} ${count === 1 ? "set" : "sets"}`;
}
