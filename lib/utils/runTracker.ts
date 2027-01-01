import { formatPace } from "@/lib/utils/pace";
import type { Exercise, ExerciseSet, ExerciseUnit } from "@/packages/shared/src";
import { getExerciseId } from "@/packages/shared/src/utils/exerciseRecords";

const TREADMILL_RUN_ID = "running-treadmill";
/** Runs that cover real ground, so GPS can measure them. */
const GPS_RUN_IDS = new Set(["outdoor-running", "trail-running", "tempo-running"]);

const METERS_PER_UNIT: Record<string, number> = { mi: 1609.344, km: 1000, m: 1, yd: 0.9144 };
const EARTH_RADIUS_METERS = 6_371_000;

/** A GPS point less certain than this would add distance the user never ran. */
const MAX_ACCURACY_METERS = 30;
/** GPS drifts a few meters while standing still, so shorter steps wait until they add up. */
const MIN_STEP_METERS = 5;
/** Faster than any sprinter, so the point is a GPS jump. */
const MAX_SPEED_METERS_PER_SECOND = 12.5;

/** About every eight seconds at an easy pace. */
const METERS_PER_CARD_UPDATE = 25;

export type RunPoint = {
  latitude: number;
  longitude: number;
  timestampMs: number;
  /** How far off the point may be, in meters. */
  accuracyMeters: number | null;
};

/** The run being timed. It is deleted when the run finishes, and only its time and distance are kept. */
export type ActiveRun = {
  exerciseId: string;
  setId: string;
  usesGps: boolean;
  /** When the run was last started or resumed. Null while paused. */
  startedAtMs: number | null;
  /** Time from before the last pause. */
  previousElapsedMs: number;
  distanceMeters: number;
  /** Where the next step is measured from. */
  lastPoint: RunPoint | null;
};

type RunExercise = Pick<Exercise, "name" | "exerciseId" | "metricType">;

export function isGpsRun(exercise: RunExercise): boolean {
  return exercise.metricType === "distance" && GPS_RUN_IDS.has(getExerciseId(exercise) ?? "");
}

/** Whether BuiltMode can time this exercise as a run. */
export function isTrackedRun(exercise: RunExercise): boolean {
  return isGpsRun(exercise) || (exercise.metricType === "distance" && getExerciseId(exercise) === TREADMILL_RUN_ID);
}

export function isRunOnSet(run: ActiveRun | null | undefined, exerciseId?: string, setId?: string): run is ActiveRun {
  return !!run && run.exerciseId === exerciseId && run.setId === setId;
}

/**
 * Whether the current set is a run that hasn't started. It can only start in the app,
 * so the Lock Screen, watch and notification say so instead of offering to finish it.
 */
export function needsRunStart(
  exercise: (RunExercise & Pick<Exercise, "id">) | undefined,
  set: Pick<ExerciseSet, "id" | "durationSec"> | undefined,
  run: ActiveRun | null | undefined,
): boolean {
  if (!exercise || !set) return false;
  return isTrackedRun(exercise) && !set.durationSec && !isRunOnSet(run, exercise.id, set.id);
}

export function getRunElapsedMs(run: ActiveRun, nowMs = Date.now()): number {
  const sinceStartedMs = run.startedAtMs === null ? 0 : Math.max(0, nowMs - run.startedAtMs);
  return run.previousElapsedMs + sinceStartedMs;
}

export function getRunElapsedSeconds(run: ActiveRun, nowMs = Date.now()): number {
  return Math.floor(getRunElapsedMs(run, nowMs) / 1000);
}

export function toMeters(distance: number, unit: ExerciseUnit | null | undefined): number {
  return distance * METERS_PER_UNIT[unit ?? "mi"];
}

/** The run's distance in the exercise's unit: two decimals for miles and kilometers, none for meters and yards. */
export function getRunDistance(run: ActiveRun, unit: ExerciseUnit | null | undefined): number {
  const distance = run.distanceMeters / METERS_PER_UNIT[unit ?? "mi"];
  const isShortUnit = unit === "m" || unit === "yd";
  return isShortUnit ? Math.round(distance) : Math.round(distance * 100) / 100;
}

/** Distance and pace as shown while running, such as "2.01 mi" and "8:48 /mi". Distance is null without GPS. */
export function getRunLabels(run: ActiveRun, unit: ExerciseUnit | null | undefined, nowMs = Date.now()) {
  const shownUnit = unit ?? "mi";
  const distance = getRunDistance(run, unit);
  const decimals = shownUnit === "mi" || shownUnit === "km" ? 2 : 0;
  return {
    distance: run.usesGps ? `${distance.toFixed(decimals)} ${shownUnit}` : null,
    pace: run.usesGps ? formatPace(distance, getRunElapsedSeconds(run, nowMs), unit) : null,
  };
}

/**
 * Whether the Lock Screen or notification card needs new numbers. The clock counts
 * on its own, so redrawing the card for every GPS point would only waste battery.
 */
export function shouldUpdateRunCard(run: ActiveRun | null, previous: ActiveRun | null): boolean {
  if (run === previous) return false;
  if (!run || !previous) return true;
  const getStep = ({ distanceMeters }: ActiveRun) => Math.floor(distanceMeters / METERS_PER_CARD_UPDATE);
  return run.setId !== previous.setId || run.startedAtMs !== previous.startedAtMs || getStep(run) !== getStep(previous);
}

function getMetersBetween(from: RunPoint, to: RunPoint): number {
  const toRadians = (degrees: number) => (degrees * Math.PI) / 180;
  const halfLatitude = toRadians(to.latitude - from.latitude) / 2;
  const halfLongitude = toRadians(to.longitude - from.longitude) / 2;
  const a =
    Math.sin(halfLatitude) ** 2 +
    Math.cos(toRadians(from.latitude)) * Math.cos(toRadians(to.latitude)) * Math.sin(halfLongitude) ** 2;
  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** Adds new GPS points to the run's distance, skipping any that can't be trusted. */
export function addPointsToRun(run: ActiveRun, points: RunPoint[]): ActiveRun {
  const { startedAtMs } = run;
  // Moving while paused doesn't count.
  if (startedAtMs === null) return run;

  let { distanceMeters, lastPoint } = run;
  for (const point of points) {
    const isAccurate = point.accuracyMeters !== null && point.accuracyMeters <= MAX_ACCURACY_METERS;
    // The phone can first report where it was before the run started.
    if (!isAccurate || point.timestampMs < startedAtMs) continue;
    if (!lastPoint) {
      lastPoint = point;
      continue;
    }

    const seconds = (point.timestampMs - lastPoint.timestampMs) / 1000;
    const meters = getMetersBetween(lastPoint, point);
    if (seconds <= 0 || meters < MIN_STEP_METERS || meters / seconds > MAX_SPEED_METERS_PER_SECOND) continue;
    distanceMeters += meters;
    lastPoint = point;
  }

  return lastPoint === run.lastPoint ? run : { ...run, distanceMeters, lastPoint };
}
