import type { Workout } from "@/functions/src/types/workout";
import { formatPace } from "@/lib/utils/pace";
import { formatTimeInput } from "@/lib/utils/time";
import { getExerciseId, isRemovedSet } from "@builtmode/shared";
import type {
  ExerciseRecord,
  ExerciseRecordHistoryEntry,
  ExerciseRecordSettings,
  ExerciseStats,
} from "@/packages/shared/src/schemas/exerciseStats";
import type {
  Exercise,
  ExerciseMetricType,
  ExerciseSet,
  NewExerciseRecord,
} from "@/packages/shared/src/types/workout";
import type { RecordType } from "@/packages/shared/src/utils/exerciseRecords";

const KG_PER_LB = 0.45359237;
const METERS_PER_UNIT: Record<string, number> = { mi: 1609.344, km: 1000, m: 1, yd: 0.9144 };

/** Card colors, in the order the cards appear. The selected record is charted in its card's color. */
/** The parts of a record the formatters read. A stored record and a just-set one both fit. */
type RecordValues = Pick<ExerciseRecord, "score" | "set" | "units" | "distanceUnit">;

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
  completion: "Completion Only",
  other: "Other",
};

/** The unit a record is shown in: the unit the exercise used when the record was set. */
export function getRecordUnit(type: RecordType, record: RecordValues): string {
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
export function getRecordValue(type: RecordType, record: RecordValues, unit = getRecordUnit(type, record)): number {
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

/** The set that earned a record, such as "225 lbs × 5", "90 lbs × 40 yd" or "3 mi in 27:30". */
export function formatRecordSet(record: RecordValues): string {
  const { set, units, distanceUnit } = record;
  if (set.weight && set.reps) return `${set.weight} ${units ?? "lbs"} × ${set.reps}`;
  if (set.weight && set.distanceMiles) return `${set.weight} ${units ?? "lbs"} × ${set.distanceMiles} ${distanceUnit ?? "yd"}`;
  if (set.distanceMiles) {
    const distance = `${set.distanceMiles} ${units ?? "mi"}`;
    return set.durationSec ? `${distance} in ${formatTimeInput(set.durationSec)}` : distance;
  }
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

/** One piece of a session summary, such as "7 sets" or "Top 225 lbs × 8". */
export type SessionSummaryPart = { value: string; label: string; labelFirst?: boolean };

/** 12600 -> "12,600"; 3.14159 -> "3.14". */
const formatAmount = (value: number) => value.toLocaleString("en-US", { maximumFractionDigits: 2 });

/** Volume is shortened from 10,000 up so the summary fits one line: 12600 -> "12.6k". */
export const formatVolume = (value: number) =>
  value >= 10_000 ? `${formatAmount(Math.round(value / 100) / 10)}k` : formatAmount(Math.round(value));

/** The set with the highest `primary` value; ties go to the higher `secondary` value. */
function topSet(sets: ExerciseSet[], primary: (set: ExerciseSet) => number, secondary: (set: ExerciseSet) => number) {
  return sets.reduce((best, set) =>
    primary(set) > primary(best) || (primary(set) === primary(best) && secondary(set) > secondary(best)) ? set : best,
  );
}

/**
 * A one-line summary of an exercise in one workout: how many sets, the best set and a
 * total, such as 7 sets · Top 225 lbs × 8 · 12,600 lbs vol. Instances logged with another
 * metric than the first are left out, since their numbers can't be added together.
 */
export function summarizeSession(
  exercises: Pick<Exercise, "metricType" | "units" | "distanceUnit" | "sets">[],
): SessionSummaryPart[] {
  if (!exercises.length) return [];
  const { metricType, units, distanceUnit } = exercises[0];
  if (metricType === "completion") return [{ value: "Completed", label: "" }];
  const sets = exercises
    .filter((exercise) => exercise.metricType === metricType)
    .flatMap((exercise) => exercise.sets)
    .filter(isLogged);
  if (!sets.length) return [];

  const count = { value: `${sets.length}`, label: sets.length === 1 ? "set" : "sets" };
  const sum = (value: (set: ExerciseSet) => number) => sets.reduce((total, set) => total + value(set), 0);
  const best = (label: string, value: string) => ({ value, label, labelFirst: true });

  switch (metricType) {
    case "weight_reps": {
      const unit = units ?? "lbs";
      const top = topSet(sets, (set) => set.weight ?? 0, (set) => set.reps ?? 0);
      return [
        count,
        best("Top", `${top.weight ?? 0} ${unit} × ${top.reps ?? 0}`),
        { value: `${formatVolume(sum((set) => (set.weight ?? 0) * (set.reps ?? 0)))} ${unit}`, label: "vol" },
      ];
    }
    case "weight_distance": {
      const distance = distanceUnit ?? "yd";
      const top = topSet(sets, (set) => set.weight ?? 0, (set) => set.distanceMiles ?? 0);
      return [
        count,
        best("Top", `${top.weight ?? 0} ${units ?? "lbs"} × ${top.distanceMiles ?? 0} ${distance}`),
        { value: `${formatAmount(sum((set) => set.distanceMiles ?? 0))} ${distance}`, label: "total" },
      ];
    }
    case "reps_only":
      return [
        count,
        best("Best", `${Math.max(...sets.map((set) => set.reps ?? 0))} reps`),
        { value: `${sum((set) => set.reps ?? 0)} reps`, label: "total" },
      ];
    case "duration":
    case "time":
      return [
        count,
        best("Longest", formatTimeInput(Math.max(...sets.map((set) => set.durationSec ?? 0)))),
        { value: formatTimeInput(sum((set) => set.durationSec ?? 0)), label: "total" },
      ];
    case "distance": {
      const unit = units ?? "mi";
      const distance = sum((set) => set.distanceMiles ?? 0);
      const total = { value: `${formatAmount(distance)} ${unit}`, label: "total" };
      // A set missing its distance or time would make the average wrong.
      const hasEveryResult = sets.every((set) => set.distanceMiles && set.durationSec);
      const pace = hasEveryResult ? formatPace(distance, sum((set) => set.durationSec ?? 0), unit) : null;
      // Pace takes the place of the longest set, so the summary still fits one line.
      if (pace) return [count, total, { value: pace, label: "pace" }];
      return [
        count,
        best("Longest", `${formatAmount(Math.max(...sets.map((set) => set.distanceMiles ?? 0)))} ${unit}`),
        total,
      ];
    }
    case "calories":
      return [count, { value: `${formatAmount(sum((set) => set.calories ?? 0))} cal`, label: "total" }];
    default:
      return [count];
  }
}

/** Tags for the records set in one workout, such as ["BEST SET PR"]. */
/** Whether a workout was finished before the exercise's fresh start, so it no longer counts toward PRs. */
export function isBeforeFreshStart(workout: Workout, { freshStartAt }: ExerciseRecordSettings): boolean {
  if (!freshStartAt) return false;
  const { completedAt } = workout;
  return completedAt.seconds === freshStartAt.seconds
    ? completedAt.nanoseconds < freshStartAt.nanoseconds
    : completedAt.seconds < freshStartAt.seconds;
}

/** One set and every PR it holds. */
export type RecordSet = { sessionId: string; setId: string; types: RecordType[]; record: ExerciseRecord };

/** The current PRs grouped by the set that holds them, since one set can hold several. */
export function groupRecordsBySet(records: ExerciseStats["records"]): RecordSet[] {
  const groups: RecordSet[] = [];
  for (const type of RECORD_ORDER) {
    const record = records[type];
    if (!record) continue;
    const group = groups.find(({ sessionId, setId }) => sessionId === record.sessionId && setId === record.set.id);
    if (group) group.types.push(type);
    else groups.push({ sessionId: record.sessionId, setId: record.set.id, types: [type], record });
  }
  return groups;
}

/** One workout's volume for an exercise, for the volume chart. */
export type VolumePoint = { sessionId: string; date: Date; value: number };

/**
 * The volume (weight × reps) of an exercise in each workout, oldest first, in the unit it
 * was last logged in. Sets logged in the other unit are converted. Workouts where the
 * exercise has no weight × reps volume are left out. `workouts` must be newest first, as
 * the exercise history query returns them. Sets that don't count toward PRs, because of a
 * fresh start or a removed PR in `settings`, don't count here either.
 */
export function getSessionVolumePoints(
  workouts: Workout[],
  exerciseId: string,
  settings: ExerciseRecordSettings = {},
): { unit: "lbs" | "kg"; points: VolumePoint[] } {
  const instances = (workout: Workout) =>
    workout.exercises.filter((exercise) => getExerciseId(exercise) === exerciseId && exercise.metricType === "weight_reps");
  const dateOf = (workout: Workout) => {
    const [year, month, day] = (workout.workoutLocalDate ?? "").split("-").map(Number);
    return year ? new Date(year, month - 1, day) : new Date(workout.completedAt.seconds * 1000);
  };

  // Older exercises may carry other units, which are treated as lbs like the rest of the app does.
  const weightUnit = (exercise?: Exercise) => (exercise?.units === "kg" ? "kg" : "lbs");
  // The first match is the unit the exercise was last logged in.
  const unit = weightUnit(workouts.map((workout) => instances(workout)[0]).find(Boolean));

  const counted = workouts.filter((workout) => !isBeforeFreshStart(workout, settings));
  const points = counted.map((workout) => {
    const value = instances(workout).reduce((total, exercise) => {
      const toUnit = weightUnit(exercise) === unit ? 1 : unit === "kg" ? KG_PER_LB : 1 / KG_PER_LB;
      const sets = exercise.sets.filter((set) => !isRemovedSet(settings.removedSets, workout.sessionId, set.id));
      const volume = sets.reduce((sum, set) => sum + (set.weight ?? 0) * (set.reps ?? 0), 0);
      return total + volume * toUnit;
    }, 0);
    return { sessionId: workout.sessionId, date: dateOf(workout), value: Math.round(value) };
  });

  return { unit, points: points.filter((point) => point.value > 0).reverse() };
}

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

/** "12/9/26", for narrow spaces. */
export function formatNumericDate(date: Date): string {
  return `${date.getMonth() + 1}/${date.getDate()}/${String(date.getFullYear()).slice(-2)}`;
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

/**
 * The record that best sums up each metric, shown when an exercise gets one number.
 * Weight + distance leads with weight: the distance is usually fixed while the load goes up.
 */
const HEADLINE_RECORD: Partial<Record<ExerciseMetricType, RecordType>> = {
  weight_reps: "bestSet",
  weight_distance: "maxWeight",
  reps_only: "maxReps",
  duration: "longestDuration",
  distance: "longestDistance",
};

export type RecordSummary = {
  type: RecordType;
  /** "263" */
  value: string;
  /** "EST. 1RM LBS" */
  unitLabel: string;
  /** "Best set 225 lbs × 5 · Dec 9" */
  detail: string;
};

/**
 * One headline record for an exercise: the one that fits its current metric, or the
 * first record it has when it was last logged with a metric that has none.
 */
export function getRecordSummary(stats: {
  metricType: ExerciseMetricType;
  records: ExerciseStats["records"];
}): RecordSummary | null {
  const preferred = HEADLINE_RECORD[stats.metricType];
  const type = preferred && stats.records[preferred] ? preferred : RECORD_ORDER.find((t) => stats.records[t]);
  return type ? summarizeRecord(type, stats.records[type]!) : null;
}

/** The record behind the exercise's newest PR, for Recent PRs. Null until a record has been beaten. */
export function getLatestRecordSummary(stats: Pick<ExerciseStats, "records" | "latestRecord">): RecordSummary | null {
  const type = stats.latestRecord?.type;
  const record = type ? stats.records[type] : undefined;
  return type && record ? summarizeRecord(type, record) : null;
}

function summarizeRecord(type: RecordType, record: ExerciseRecord): RecordSummary {
  const unit = getRecordUnit(type, record);
  const unitLabel = type === "bestSet" ? `EST. 1RM ${unit}` : type === "longestDuration" ? "TIME" : unit;
  const title = RECORD_LABELS[type].title;
  const label = title.charAt(0) + title.slice(1).toLowerCase();
  const setText = type === "bestSet" || type === "maxWeight" ? ` ${formatRecordSet(record)}` : "";
  return {
    type,
    value: formatRecordValue(type, getRecordValue(type, record)),
    unitLabel: unitLabel.toUpperCase(),
    detail: `${label}${setText} · ${formatShortDate(new Date(record.achievedAt.seconds * 1000))}`,
  };
}

export type NewRecordGroup = {
  exerciseId: string;
  name: string;
  /** Rows such as { label: "BEST SET", value: "295 lbs × 3 · est. 1RM 325" }. */
  records: { type: RecordType; label: string; value: string }[];
};

/** A new record as one line, such as "295 lbs" or "295 lbs × 3 · est. 1RM 325". */
export function formatNewRecord(type: RecordType, record: RecordValues): string {
  const unit = getRecordUnit(type, record);
  const value = formatRecordValue(type, getRecordValue(type, record, unit));
  if (type === "bestSet") return `${formatRecordSet(record)} · est. 1RM ${value}`;
  return unit ? `${value} ${unit}` : value;
}

/**
 * Groups the PRs a workout just set by exercise, keeping the order the exercises were
 * logged in and listing each exercise's records in RECORD_ORDER.
 */
export function groupNewRecords(newRecords: NewExerciseRecord[]): NewRecordGroup[] {
  const groups = new Map<string, NewRecordGroup>();
  for (const { exerciseId, name } of newRecords) {
    if (!groups.has(exerciseId)) groups.set(exerciseId, { exerciseId, name, records: [] });
  }
  for (const group of groups.values()) {
    group.records = RECORD_ORDER.flatMap((type) => {
      const match = newRecords.find((entry) => entry.exerciseId === group.exerciseId && entry.recordType === type);
      if (!match) return [];
      return [{ type, label: RECORD_LABELS[type].title.toUpperCase(), value: match.record ? formatNewRecord(type, match.record) : "" }];
    });
  }
  return [...groups.values()];
}
