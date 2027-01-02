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

/** How many bars the Run Signature card draws, whatever the distance. */
const PACE_SIGNATURE_LENGTH = 40;
/** Shorter runs have too few GPS points to show how the pace changed. */
const MIN_SIGNATURE_METERS = 1000;
const MIN_PROGRESS_STEP_METERS = 25;

/** About every eight seconds at an easy pace. */
const METERS_PER_CARD_UPDATE = 25;

export type RunPoint = {
  latitude: number;
  longitude: number;
  timestampMs: number;
  /** How far off the point may be, in meters. */
  accuracyMeters: number | null;
};

/** How long it took to get this far, without pauses. Holds no location. */
type RunProgress = { meters: number; elapsedMs: number };

/** The run being timed. It is deleted when the run finishes, and only its time, distance and pace are kept. */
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
  /** Becomes the pace signature. Missing when part of the run wasn't measured. */
  progress?: RunProgress[];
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

/** Meters in another unit: two decimals for miles and kilometers, none for meters and yards. */
export function fromMeters(meters: number, unit: ExerciseUnit | null | undefined): number {
  const distance = meters / METERS_PER_UNIT[unit ?? "mi"];
  const isShortUnit = unit === "m" || unit === "yd";
  return isShortUnit ? Math.round(distance) : Math.round(distance * 100) / 100;
}

/** The run's distance in the exercise's unit. */
export function getRunDistance(run: ActiveRun, unit: ExerciseUnit | null | undefined): number {
  return fromMeters(run.distanceMeters, unit);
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

/**
 * Notes the run's progress every 25 meters. Longer runs use longer steps, because the signature
 * always has the same number of bars.
 */
function addProgress(progress: RunProgress[], next: RunProgress): RunProgress[] {
  const last = progress.at(-1);
  const step = Math.max(MIN_PROGRESS_STEP_METERS, next.meters / (PACE_SIGNATURE_LENGTH * 2));
  return last && next.meters - last.meters < step ? progress : [...progress, next];
}

/** The time at this distance, assuming an even pace between the two nearest notes. */
function getElapsedMsAt(progress: RunProgress[], meters: number): number {
  const nextIndex = Math.max(1, progress.findIndex((item) => item.meters >= meters));
  const from = progress[nextIndex - 1];
  const to = progress[nextIndex];
  return from.elapsedMs + ((meters - from.meters) / (to.meters - from.meters)) * (to.elapsedMs - from.elapsedMs);
}

/**
 * The run cut into 40 equal distances, each with its speed compared to the average: 1 is average,
 * 1.1 is 10% faster. Null for a short run or one that wasn't fully measured.
 */
export function getPaceSignature({ distanceMeters, progress }: ActiveRun): number[] | null {
  if (!progress || progress.length < 2 || distanceMeters < MIN_SIGNATURE_METERS) return null;

  const first = progress[0];
  const last = progress[progress.length - 1];
  const partMeters = (last.meters - first.meters) / PACE_SIGNATURE_LENGTH;
  const averagePartMs = (last.elapsedMs - first.elapsedMs) / PACE_SIGNATURE_LENGTH;
  return Array.from({ length: PACE_SIGNATURE_LENGTH }, (_, index) => {
    const startMs = getElapsedMsAt(progress, first.meters + partMeters * index);
    // Rounding can put the end of the last part just past the last note.
    const endMs = index === PACE_SIGNATURE_LENGTH - 1
      ? last.elapsedMs
      : getElapsedMsAt(progress, first.meters + partMeters * (index + 1));
    return Math.max(0.01, Math.round((averagePartMs / (endMs - startMs)) * 100) / 100);
  });
}

/** Turns a saved signature back into progress, so a finished run can be continued. */
export function getProgressFromSignature(signature: number[], distanceMeters: number, elapsedMs: number): RunProgress[] {
  const partTimes = signature.map((speed) => 1 / speed);
  const totalTime = partTimes.reduce((total, time) => total + time, 0);
  const progress: RunProgress[] = [{ meters: 0, elapsedMs: 0 }];
  partTimes.forEach((time, index) => {
    progress.push({
      meters: (distanceMeters * (index + 1)) / signature.length,
      elapsedMs: progress[index].elapsedMs + (time / totalTime) * elapsedMs,
    });
  });
  return progress;
}

/** Adds new GPS points to the run's distance, skipping any that can't be trusted. */
export function addPointsToRun(run: ActiveRun, points: RunPoint[]): ActiveRun {
  const { startedAtMs } = run;
  // Moving while paused doesn't count.
  if (startedAtMs === null) return run;

  let { distanceMeters, lastPoint, progress } = run;
  const noteProgress = (point: RunPoint) => {
    const elapsedMs = run.previousElapsedMs + point.timestampMs - startedAtMs;
    if (progress) progress = addProgress(progress, { meters: distanceMeters, elapsedMs });
  };

  for (const point of points) {
    const isAccurate = point.accuracyMeters !== null && point.accuracyMeters <= MAX_ACCURACY_METERS;
    // The phone can first report where it was before the run started.
    if (!isAccurate || point.timestampMs < startedAtMs) continue;
    if (!lastPoint) {
      lastPoint = point;
      noteProgress(point);
      continue;
    }

    const seconds = (point.timestampMs - lastPoint.timestampMs) / 1000;
    const meters = getMetersBetween(lastPoint, point);
    if (seconds <= 0 || meters < MIN_STEP_METERS || meters / seconds > MAX_SPEED_METERS_PER_SECOND) continue;
    distanceMeters += meters;
    lastPoint = point;
    noteProgress(point);
  }

  return lastPoint === run.lastPoint ? run : { ...run, distanceMeters, lastPoint, ...(progress && { progress }) };
}
