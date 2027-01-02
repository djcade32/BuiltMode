import dayjs from "@/lib/dayjs";
import { formatPace } from "@/lib/utils/pace";
import { fromMeters, isTrackedRun, toMeters } from "@/lib/utils/runTracker";
import { durationTimeString } from "@/lib/utils/time";
import { getWorkoutGroups } from "@/lib/utils/workoutGroups";
import { getWorkoutMuscles, type WorkoutMuscles } from "@/lib/utils/workoutMuscles";
import type { CustomExercise } from "@/packages/shared/src/schemas/custom-exercise";
import type { Exercise, ExerciseSet, ExerciseUnit, NewExerciseRecord } from "@/packages/shared/src/types/workout";
import { getExerciseId } from "@/packages/shared/src/utils/exerciseRecords";

/** Rows the card has room for, including the "+N more" line. */
export const MAX_SHARE_CARD_ROWS = 5;

const KG_TO_LBS = 2.20462;

export type ShareCardStat = { label: string; value: string; unit?: string };

export type ShareCardExerciseRow = {
  id: string;
  name: string;
  setCount: number;
  isPR: boolean;
  /** Rows that share a superset ID are drawn with a bracket. */
  supersetId?: string;
};

export type ShareCardWeek =
  | { kind: "practice" }
  | {
      kind: "official";
      activeDays: number;
      targetDays: number;
      streakWeeks: number;
      /** The week's first day, YYYY-MM-DD. */
      weekId: string;
    };

/** What the weekly target image shows. */
export type ShareCardTarget = { days: number; streakWeeks: number; weekLine: string; finishLine: string };

/** What the run images show. */
export type ShareCardRun = {
  /** "3.11" */
  distance: string;
  /** "MILES" */
  unit: string;
  /** Pace and time. Empty when the run has no time. */
  stats: { label: string; value: string }[];
  /** Set only for a GPS run long enough to show how its pace changed. */
  paceSignature?: number[];
};

export type WorkoutShareCardData = {
  title: string;
  dateLine?: string;
  stats: ShareCardStat[];
  rows: ShareCardExerciseRow[];
  moreCount: number;
  week?: ShareCardWeek;
  /** Set only when this workout was on the day the weekly target was reached. */
  target?: ShareCardTarget;
  /** Missing when no main muscle is known, as for a run. */
  muscles?: WorkoutMuscles;
  run?: ShareCardRun;
  handle?: string;
};

const recorded = (value: number | undefined): value is number =>
  typeof value === "number" && Number.isFinite(value) && value > 0;

/** A set counts once any value was entered, the same rule the session summaries use. */
const isLogged = (set: ExerciseSet) =>
  recorded(set.weight) || recorded(set.reps) || recorded(set.distanceMiles) || recorded(set.durationSec)
  || recorded(set.timeSeconds) || recorded(set.calories);

/** A completion-only activity has no values, so its one entry always counts. */
export const countLoggedSets = ({ metricType, sets }: Exercise) =>
  metricType === "completion" ? sets.length : sets.filter(isLogged).length;

const formatNumber = (value: number) => Math.round(value).toLocaleString("en-US");

/** 2520 -> 42 min; 3900 -> 1:05 hr. */
export function formatShareDuration(seconds: number): ShareCardStat {
  const minutes = Math.max(0, Math.round(seconds / 60));
  if (minutes < 60) return { label: "Time", value: String(minutes), unit: "min" };
  const rest = minutes % 60;
  return { label: "Time", value: `${Math.floor(minutes / 60)}:${rest < 10 ? "0" : ""}${rest}`, unit: "hr" };
}

/** Up to 99,999 stays exact; above that it shortens to 123.4k so it fits its column. */
export function formatShareVolume(value: number): string {
  if (value < 100_000) return formatNumber(value);
  return `${(Math.round(value / 100) / 10).toLocaleString("en-US")}k`;
}

function weightUnit(exercise: Exercise, set: ExerciseSet): "lbs" | "kg" {
  if (exercise.units === "kg" || exercise.units === "lbs") return exercise.units;
  return set.weightUnit ?? "lbs";
}

/**
 * Total weight × reps over weight + reps sets. Mixed units are converted to the unit
 * most of those sets used, so the total is never a sum of lbs and kg.
 */
function totalVolume(exercises: Exercise[]): { value: number; unit: "lbs" | "kg" } | null {
  const sets = exercises
    .filter((exercise) => exercise.metricType === "weight_reps")
    .flatMap((exercise) => exercise.sets
      .filter((set) => recorded(set.weight) && recorded(set.reps))
      .map((set) => ({ load: set.weight! * set.reps!, unit: weightUnit(exercise, set) })));
  if (!sets.length) return null;
  const kgSets = sets.filter((set) => set.unit === "kg").length;
  const unit = kgSets > sets.length - kgSets ? "kg" : "lbs";
  const value = sets.reduce((total, set) => {
    if (set.unit === unit) return total + set.load;
    return total + (unit === "lbs" ? set.load * KG_TO_LBS : set.load / KG_TO_LBS);
  }, 0);
  return { value, unit };
}

/** The middle stat: volume when there is any, otherwise the next total that means something. */
function workStat(exercises: Exercise[]): ShareCardStat {
  const volume = totalVolume(exercises);
  if (volume) return { label: "Volume", value: formatShareVolume(volume.value), unit: volume.unit };
  const sets = exercises.flatMap((exercise) => exercise.sets);
  const reps = sets.reduce((total, set) => total + (recorded(set.reps) ? set.reps : 0), 0);
  if (reps) return { label: "Reps", value: formatNumber(reps) };
  const calories = sets.reduce((total, set) => total + (recorded(set.calories) ? set.calories : 0), 0);
  if (calories) return { label: "Calories", value: formatNumber(calories), unit: "cal" };
  return { label: "Exercises", value: String(exercises.filter((exercise) => countLoggedSets(exercise) > 0).length) };
}

/**
 * Extra days past the target don't count as reaching it again. A second workout on the
 * same day does, because the active day count is all we have to go on.
 */
function buildTarget(week: ShareCardWeek | undefined, name = "", displayDate = ""): ShareCardTarget | null {
  if (week?.kind !== "official" || !week.targetDays || week.activeDays !== week.targetDays) return null;
  return {
    days: week.targetDays,
    streakWeeks: week.streakWeeks,
    weekLine: `Week of ${dayjs(week.weekId).format("MMM D")}`,
    finishLine: [name.trim() ? `Finished with ${name.trim()}` : "Finished", displayDate].filter(Boolean).join(" · "),
  };
}

const DISTANCE_UNIT_LABELS: Partial<Record<ExerciseUnit, string>> = { mi: "MILE", km: "KILOMETER", m: "METER", yd: "YARD" };

/**
 * The longest GPS run with a pace signature, so the bars match the numbers. Without one,
 * all of the workout's runs are added together.
 */
function buildRun(exercises: Exercise[]): ShareCardRun | null {
  const runs = exercises.filter(isTrackedRun).flatMap((exercise) => exercise.sets
    .filter((set) => recorded(set.distanceMiles))
    .map((set) => {
      const unit = exercise.units ?? set.distanceUnit ?? "mi";
      return { unit, meters: toMeters(set.distanceMiles!, unit), seconds: set.durationSec, paceSignature: set.paceSignature };
    }));
  if (!runs.length) return null;

  const longest = runs.filter((run) => run.paceSignature).sort((a, b) => b.meters - a.meters)[0];
  const shown = longest ? [longest] : runs;
  const { unit } = shown[0];
  const distance = fromMeters(shown.reduce((total, run) => total + run.meters, 0), unit);
  // A total time that misses one of the runs would make the pace look too fast.
  const hasTimes = shown.every((run) => recorded(run.seconds));
  const seconds = hasTimes ? shown.reduce((total, run) => total + run.seconds!, 0) : 0;
  const [pace, paceUnit] = formatPace(distance, seconds, unit)?.split(" ") ?? [];

  return {
    distance: distance.toLocaleString("en-US"),
    unit: `${DISTANCE_UNIT_LABELS[unit] ?? "MILE"}${distance === 1 ? "" : "S"}`,
    stats: [
      ...(pace ? [{ label: `PACE ${paceUnit.toUpperCase()}`, value: pace }] : []),
      ...(seconds ? [{ label: "TIME", value: durationTimeString(seconds) }] : []),
    ],
    ...(longest && { paceSignature: longest.paceSignature }),
  };
}

/** Builds everything the share image shows from the finished workout. */
export function buildWorkoutShareCard({
  name,
  durationSeconds,
  displayDate,
  displayTime,
  exercises,
  newRecords = [],
  week,
  username,
  customExercises,
}: {
  name?: string;
  durationSeconds?: number;
  /** Preformatted workout date, e.g. "Thursday, Dec 10". */
  displayDate?: string;
  /** Preformatted workout time, e.g. "5:27 AM". */
  displayTime?: string;
  exercises: Exercise[];
  /** Only the exercise is needed, to know which rows get a PR badge. */
  newRecords?: (Pick<NewExerciseRecord, "exerciseId" | "name"> & Partial<NewExerciseRecord>)[];
  week?: ShareCardWeek;
  username?: string;
  /** The user's saved exercises, for the muscles they picked. */
  customExercises?: CustomExercise[];
}): WorkoutShareCardData {
  const prIds = new Set(newRecords.map((record) => record.exerciseId));
  const prNames = new Set(newRecords.map((record) => record.name.trim().toLowerCase()));
  const isPR = (exercise: Exercise) =>
    exercise.exerciseId ? prIds.has(exercise.exerciseId) : prNames.has(exercise.name.trim().toLowerCase());

  // Superset partners stay next to each other; exercises with nothing logged are left out.
  const allRows: ShareCardExerciseRow[] = getWorkoutGroups(exercises)
    .flatMap((group) => group.exercises.map((exercise) => ({
      id: exercise.id,
      name: exercise.name.trim() || "Exercise",
      setCount: countLoggedSets(exercise),
      isPR: isPR(exercise),
      ...(group.kind === "superset" ? { supersetId: group.supersetId } : {}),
    })))
    .filter((row) => row.setCount > 0);

  // When the list overflows, the last row becomes "+N more", so the card never grows.
  const visible = allRows.length > MAX_SHARE_CARD_ROWS ? MAX_SHARE_CARD_ROWS - 1 : allRows.length;
  const setExercises = exercises.filter((exercise) => exercise.metricType !== "completion");
  const totalSets = setExercises.reduce((total, exercise) => total + countLoggedSets(exercise), 0);
  const isCompletionOnly = exercises.length > 0 && setExercises.length === 0;

  const when = displayDate && displayTime ? `${displayDate} · ${displayTime}` : displayDate || displayTime;
  const handle = username?.trim();
  const target = buildTarget(week, name, displayDate);
  const run = buildRun(exercises);
  const muscles = getWorkoutMuscles(
    exercises.map((exercise) => ({ exerciseId: getExerciseId(exercise), setCount: countLoggedSets(exercise) })),
    customExercises,
  );

  return {
    title: name?.trim() || "Workout",
    ...(when ? { dateLine: when } : {}),
    stats: [
      ...(typeof durationSeconds === "number" && durationSeconds > 0 ? [formatShareDuration(durationSeconds)] : []),
      workStat(exercises),
      // A class on its own has no sets to show.
      ...(isCompletionOnly ? [] : [{ label: "Sets", value: String(totalSets) }]),
    ],
    rows: allRows.slice(0, visible),
    moreCount: allRows.length - visible,
    ...(week ? { week } : {}),
    ...(target ? { target } : {}),
    ...(muscles ? { muscles } : {}),
    ...(run ? { run } : {}),
    ...(handle ? { handle: `@${handle}` } : {}),
  };
}
