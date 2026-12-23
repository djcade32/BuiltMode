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

/** Formats one set, weight first, e.g. "135 lbs x 8" or "50 lbs x 40 yd". */
function formatSet(exercise: Exercise, set: ExerciseSet): string {
  const reps = recorded(set.reps) ? `${set.reps} rep${set.reps === 1 ? "" : "s"}` : "";
  switch (exercise.metricType) {
    case "weight_reps": {
      const unit =
        exercise.units === "kg" || exercise.units === "lbs" ? exercise.units : (set.weightUnit ?? "lbs");
      const weight = recorded(set.weight) ? `${set.weight} ${unit}` : "";
      if (weight && recorded(set.reps)) return `${weight} x ${set.reps}`;
      return weight || reps;
    }
    case "weight_distance": {
      const weight = recorded(set.weight) ? `${set.weight} ${exercise.units ?? "lbs"}` : "";
      const distance = recorded(set.distanceMiles) ? `${set.distanceMiles} ${exercise.distanceUnit ?? "yd"}` : "";
      return [weight, distance].filter(Boolean).join(" x ");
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

/**
 * Builds the text shared after a workout: an intro, the workout name, a date
 * line, then each exercise with one set per line, separated by blank lines.
 */
export function formatWorkoutShareMessage({
  name,
  durationSeconds,
  displayDate,
  displayTime,
  exercises,
  link,
}: {
  name?: string;
  durationSeconds?: number;
  /** Preformatted workout date, e.g. "Thursday, Dec 10". */
  displayDate?: string;
  /** Preformatted workout time, e.g. "5:27 AM". */
  displayTime?: string;
  exercises: Exercise[];
  /** Opens this workout in BuiltMode, or the app store when it isn't installed. */
  link: string;
}): string {
  const title = name?.trim() || "Workout";
  // e.g. "Thursday, Dec 10 at 5:27 AM · 45 min"; any missing part is left out.
  const when = displayDate && displayTime ? `${displayDate} at ${displayTime}` : displayDate || displayTime;
  const dateLine = [when, recorded(durationSeconds) ? formatDuration(durationSeconds) : ""]
    .filter(Boolean)
    .join(" · ");

  const formatExercise = (exercise: Exercise, label?: string) => {
    const name = label ? `${label} · ${exercise.name}` : exercise.name;
    if (exercise.metricType === "completion") return [name, "Completed"];
    const setText = label ? "set" : formatSetText(exercise.metricType);
    if (!exercise.sets.length) return [name, `No ${setText}s recorded`];
    return [
      name,
      ...exercise.sets.map((set, index) =>
        `${firstLetterToUpperCase(setText)} ${index + 1}: ${formatSet(exercise, set) || "details not recorded"}`),
    ];
  };
  // Each block is one exercise, or a superset heading followed by its exercises.
  const blocks = getWorkoutGroups(exercises).map((group) => {
    if (group.kind === "exercise") return formatExercise(group.exercises[0]).join("\n");
    const rounds = group.exercises[0].sets.length;
    return [
      `Superset ${group.label} · ${rounds} ${rounds === 1 ? "round" : "rounds"}`,
      ...group.exercises.map((exercise, index) => formatExercise(exercise, `${group.label}${index + 1}`).join("\n")),
    ].join("\n");
  });

  return [
    "Check out this workout I just completed! 💪",
    "",
    title,
    ...(dateLine ? [dateLine] : []),
    ...blocks.flatMap((block) => ["", block]),
    "",
    "Try it in BuiltMode:",
    link,
  ].join("\n");
}
