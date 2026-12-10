import { getWorkoutGroups } from "@/lib/utils/workoutGroups";
import type { Exercise, ExerciseMetricType, ExerciseSet } from "@/packages/shared/src/types/workout";
import { firstLetterToUpperCase } from "./string";

function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const remainder = total % 60;
  return (
    [hours ? `${hours} hr` : "", minutes ? `${minutes} min` : "", remainder ? `${remainder} sec` : ""]
      .filter(Boolean)
      .join(" ") || "0 sec"
  );
}

const recorded = (value: number | undefined): value is number =>
  typeof value === "number" && Number.isFinite(value);

function formatSet(exercise: Exercise, set: ExerciseSet): string {
  const reps = recorded(set.reps) ? `${set.reps} rep${set.reps === 1 ? "" : "s"}` : "";
  switch (exercise.metricType) {
    case "weight_reps": {
      const unit =
        exercise.units === "kg" || exercise.units === "lbs" ? exercise.units : (set.weightUnit ?? "lbs");
      const weight = recorded(set.weight) ? `${set.weight} ${unit}` : "";
      return [reps, weight].filter(Boolean).join(" at ");
    }
    case "weight_distance": {
      const weight = recorded(set.weight) ? `${set.weight} ${exercise.units ?? "lbs"}` : "";
      const distance = recorded(set.distanceMiles) ? `${set.distanceMiles} ${exercise.distanceUnit ?? "yd"}` : "";
      return [weight, distance].filter(Boolean).join(" for ");
    }
    case "reps_only":
      return reps;
    case "duration":
    case "time": {
      const seconds =
        exercise.metricType === "time"
          ? (set.timeSeconds ?? set.durationSec)
          : (set.durationSec ?? set.timeSeconds);
      return recorded(seconds) ? formatDuration(seconds) : "";
    }
    case "distance": {
      const unit =
        exercise.units && ["mi", "km", "m", "yd"].includes(exercise.units)
          ? exercise.units
          : (set.distanceUnit ?? "mi");
      const distance = recorded(set.distanceMiles) ? `${set.distanceMiles} ${unit}` : "";
      const time = recorded(set.durationSec) ? formatDuration(set.durationSec) : "";
      return [distance, time].filter(Boolean).join(" in ");
    }
    case "calories":
      return recorded(set.calories) ? `${set.calories} cal` : "";
    default:
      return "";
  }
}

function formatSetText(metricType: ExerciseMetricType): string {
  switch (metricType) {
    case "weight_reps":
    case "calories":
    case "time":
      return "set";
    case "reps_only":
    case "duration":
      return "round";
    case "distance":
      return "attempt";
    default:
      return "set";
  }
}

export function formatWorkoutShareMessage({
  name,
  durationSeconds,
  exercises,
}: {
  name?: string;
  durationSeconds?: number;
  exercises: Exercise[];
}): string {
  const title = name?.trim() || "Workout";
  const heading = recorded(durationSeconds) ? `${title} — ${formatDuration(durationSeconds)}` : title;
  const formatExercise = (exercise: Exercise, label?: string) => {
    const name = label ? `${label} · ${exercise.name}` : exercise.name;
    const sets = exercise.sets.map((set) => formatSet(exercise, set));
    const setText = label ? "set" : formatSetText(exercise.metricType);
    if (!sets.length) return `${name}: no ${setText}s recorded`;
    if (sets[0] && sets.every((set) => set === sets[0])) {
      return `${name}: ${sets.length} ${setText}${sets.length === 1 ? "" : "s"} × ${sets[0]}`;
    }
    return `${name}:\n${sets.map((set, index) => `  ${firstLetterToUpperCase(setText)} ${index + 1}: ${set || "details not recorded"}`).join("\n")}`;
  };
  const details = getWorkoutGroups(exercises).flatMap((group) => {
    if (group.kind === "exercise") return [formatExercise(group.exercises[0])];
    const rounds = group.exercises[0].sets.length;
    return [
      `Superset ${group.label} · ${rounds} ${rounds === 1 ? "round" : "rounds"}`,
      ...group.exercises.map((exercise, index) => formatExercise(exercise, `${group.label}${index + 1}`)),
    ];
  });
  return [
    "Check out this workout I just completed! 💪",
    "",
    heading,
    ...details,
    "",
    "Logged with BuiltMode",
    "Download BuiltMode: https://apps.apple.com/us/app/builtmode/id6785689135",
  ].join("\n");
}
