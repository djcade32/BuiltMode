import { formatTimeInput } from "@/lib/utils/time";
import { getExerciseId } from "@builtmode/shared";
import type { ExerciseRecord, ExerciseRecordHistoryEntry } from "@/packages/shared/src/schemas/exerciseStats";
import type { Exercise, ExerciseMetricType, ExerciseSet } from "@/packages/shared/src/types/workout";
import type { RecordType } from "@/packages/shared/src/utils/exerciseRecords";

const KG_PER_LB = 0.45359237;
const METERS_PER_UNIT: Record<string, number> = { mi: 1609.344, km: 1000, m: 1, yd: 0.9144 };

/** Card colors, in the order the cards appear. The selected record is charted in its card's color. */
export const RECORD_COLORS = ["#C6A34A", "#7FA3C4", "#8FBF9F", "#C48FB5"];

/** The order record cards appear in. */
export const RECORD_ORDER: RecordType[] = ["bestSet", "maxWeight", "maxReps", "longestDuration", "longestDistance"];

export const RECORD_LABELS: Record<RecordType, { title: string; caption: string; chartSubtitle: string }> = {
  bestSet: { title: "Best Set", caption: "EST. 1RM", chartSubtitle: "Est. 1RM each time you set a PR" },
  maxWeight: { title: "Max Weight", caption: "HEAVIEST SET", chartSubtitle: "Heaviest set each time you set a PR" },
  maxReps: { title: "Max Reps", caption: "MOST REPS", chartSubtitle: "Most reps each time you set a PR" },
  longestDuration: { title: "Longest Time", caption: "LONGEST SET", chartSubtitle: "Longest set each time you set a PR" },
  longestDistance: { title: "Longest Distance", caption: "FARTHEST", chartSubtitle: "Farthest set each time you set a PR" },
};

export const METRIC_TYPE_LABELS: Record<ExerciseMetricType, string> = {
  weight_reps: "Weight + Reps",
  weight_distance: "Weight + Distance",
  reps_only: "Reps Only",
  duration: "Duration",
  distance: "Distance",
  calories: "Calories",
  time: "Time",
  other: "Other",
};

/** The unit a record is shown in: the unit the exercise used when the record was set. */
export function getRecordUnit(type: RecordType, record: ExerciseRecord): string {
  if (type === "maxWeight" || type === "bestSet") return record.units ?? "lbs";
  if (type === "longestDistance") return record.distanceUnit ?? record.units ?? "mi";
  if (type === "maxReps") return "reps";
  return "";
}

const round = (value: number, decimals: number) => {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
};

/**
 * The record's headline number in `unit`. It is worked out from the stored score
 * (kg, meters, reps or seconds), so older PRs logged in another unit chart in the same unit.
 */
export function getRecordValue(type: RecordType, record: ExerciseRecord, unit = getRecordUnit(type, record)): number {
  if (type === "maxWeight" || type === "bestSet") {
    const weight = unit === "kg" ? record.score : record.score / KG_PER_LB;
    return type === "bestSet" ? Math.round(weight) : round(weight, 1);
  }
  if (type === "longestDistance") return round(record.score / (METERS_PER_UNIT[unit] ?? 1), 2);
  return record.score;
}

/** "263", or "1:30" for times. */
export function formatRecordValue(type: RecordType, value: number): string {
  return type === "longestDuration" ? formatTimeInput(value) : `${value}`;
}

/** The set that earned a record, such as "225 lbs × 5" or "90 lbs × 40 yd". */
export function formatRecordSet(record: ExerciseRecord): string {
  const { set, units, distanceUnit } = record;
  if (set.weight && set.reps) return `${set.weight} ${units ?? "lbs"} × ${set.reps}`;
  if (set.weight && set.distanceMiles) return `${set.weight} ${units ?? "lbs"} × ${set.distanceMiles} ${distanceUnit ?? "yd"}`;
  if (set.distanceMiles) return `${set.distanceMiles} ${units ?? "mi"}`;
  if (set.reps) return `${set.reps} reps`;
  if (set.durationSec) return formatTimeInput(set.durationSec);
  return "";
}

export type RecordChartPoint = { date: Date; value: number };

/**
 * One point per PR for the selected record, oldest first, in the current record's unit.
 * Falls back to the current record alone when no history exists yet (before the backfill runs).
 */
export function getRecordChartPoints(
  type: RecordType,
  current: ExerciseRecord,
  history: ExerciseRecordHistoryEntry[],
): RecordChartPoint[] {
  const unit = getRecordUnit(type, current);
  const entries: ExerciseRecord[] = history.filter((entry) => entry.recordType === type);
  return (entries.length ? entries : [current])
    .map((entry) => ({ date: new Date(entry.achievedAt.seconds * 1000), value: getRecordValue(type, entry, unit) }))
    .sort((a, b) => a.date.getTime() - b.date.getTime());
}

/** "+59 lbs", or null when there is nothing to compare yet. */
export function formatRecordGain(type: RecordType, points: RecordChartPoint[], unit: string): string | null {
  if (points.length < 2) return null;
  const gain = round(points[points.length - 1].value - points[0].value, 2);
  const value = type === "longestDuration" ? formatTimeInput(gain) : `${gain}`;
  return `+${value}${unit ? ` ${unit}` : ""}`;
}

const isLogged = (set: ExerciseSet) =>
  !!(set.weight || set.reps || set.distanceMiles || set.durationSec || set.calories);

/** A short summary of one exercise's sets, such as "185×8  205×6  225×5 lbs". */
export function formatSessionSets(exercise: Pick<Exercise, "metricType" | "units" | "distanceUnit" | "sets">): string {
  const sets = exercise.sets.filter(isLogged);
  if (!sets.length) return "";
  const join = (values: string[], suffix = "") => `${values.join("  ")}${suffix ? ` ${suffix}` : ""}`;

  switch (exercise.metricType) {
    case "weight_reps":
      return join(sets.map((set) => `${set.weight ?? 0}×${set.reps ?? 0}`), exercise.units ?? "lbs");
    case "weight_distance":
      return join(
        sets.map((set) => `${set.weight ?? 0}${exercise.units ?? "lbs"}×${set.distanceMiles ?? 0}`),
        exercise.distanceUnit ?? "yd",
      );
    case "reps_only":
      return join(sets.map((set) => `${set.reps ?? 0}`), "reps");
    case "duration":
    case "time":
      return join(sets.map((set) => formatTimeInput(set.durationSec ?? 0)));
    case "distance":
      return join(sets.map((set) => `${set.distanceMiles ?? 0}`), exercise.units ?? "mi");
    case "calories":
      return join(sets.map((set) => `${set.calories ?? 0}`), "cal");
    default:
      return "";
  }
}

/** Tags for the records set in one workout, such as ["BEST SET PR"]. */
export function getSessionRecordTags(sessionId: string, history: ExerciseRecordHistoryEntry[]): string[] {
  return RECORD_ORDER.filter((type) =>
    history.some((entry) => entry.sessionId === sessionId && entry.recordType === type),
  ).map((type) => `${RECORD_LABELS[type].title.toUpperCase()} PR`);
}

/** "Dec 9", with the year only when it is not this year. */
export function formatShortDate(date: Date, today = new Date()): string {
  const month = date.toLocaleString("en-US", { month: "short" });
  const year = date.getFullYear() === today.getFullYear() ? "" : `, ${date.getFullYear()}`;
  return `${month} ${date.getDate()}${year}`;
}

/** "Dec 9, 2026". */
export function formatFullDate(date: Date): string {
  return `${date.toLocaleString("en-US", { month: "short" })} ${date.getDate()}, ${date.getFullYear()}`;
}

/** The link to an exercise's PR screen, or null when the exercise has no usable ID. */
export function getExerciseDetailsHref(exercise: Pick<Exercise, "name" | "exerciseId" | "metricType">) {
  const exerciseId = getExerciseId(exercise);
  if (!exerciseId) return null;
  return {
    pathname: "/exercise/[exerciseId]" as const,
    params: { exerciseId, name: exercise.name, metricType: exercise.metricType },
  };
}
