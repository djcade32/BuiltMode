import {
  addPointsToRun, getRunDistance, getRunElapsedSeconds, getRunLabels, isGpsRun, isTrackedRun, needsRunStart, shouldUpdateRunCard,
  type ActiveRun, type RunPoint,
} from "@/lib/utils/runTracker";

const run = (changes: Partial<ActiveRun> = {}): ActiveRun => ({
  exerciseId: "run", setId: "1", usesGps: true, startedAtMs: 0, previousElapsedMs: 0, distanceMeters: 0, lastPoint: null, ...changes,
});
/** A point this many meters north of the start. One degree of latitude is about 111,195 meters. */
const point = (meters: number, seconds: number, accuracyMeters: number | null = 5): RunPoint => ({
  latitude: 40 + meters / 111_195, longitude: -75, timestampMs: seconds * 1000, accuracyMeters,
});

test("only GPS runs and the treadmill are timed", () => {
  const distance = (exerciseId: string) => ({ name: "", exerciseId, metricType: "distance" as const });
  expect(["outdoor-running", "trail-running", "tempo-running"].every((id) => isGpsRun(distance(id)))).toBe(true);
  expect(isGpsRun(distance("running-treadmill"))).toBe(false);
  expect(isTrackedRun(distance("running-treadmill"))).toBe(true);
  expect(isTrackedRun(distance("cycling"))).toBe(false);
  expect(isTrackedRun({ ...distance("outdoor-running"), metricType: "duration" })).toBe(false);
  // Older workouts were saved without an exercise ID.
  expect(isGpsRun({ name: "Outdoor Running", metricType: "distance" })).toBe(true);
});

test("a run needs starting until it is being timed or has a time", () => {
  const outdoor = { id: "run", name: "Outdoor Running", exerciseId: "outdoor-running", metricType: "distance" as const };
  expect(needsRunStart(outdoor, { id: "1" }, null)).toBe(true);
  expect(needsRunStart({ ...outdoor, exerciseId: "running-treadmill" }, { id: "1" }, null)).toBe(true);
  // A run on another set doesn't count.
  expect(needsRunStart(outdoor, { id: "2" }, run())).toBe(true);
  expect(needsRunStart(outdoor, { id: "1" }, run())).toBe(false);
  expect(needsRunStart(outdoor, { id: "1" }, run({ startedAtMs: null }))).toBe(false);
  expect(needsRunStart(outdoor, { id: "1", durationSec: 1650 }, null)).toBe(false);
  expect(needsRunStart({ ...outdoor, exerciseId: "cycling" }, { id: "1" }, null)).toBe(false);
  expect(needsRunStart(outdoor, undefined, null)).toBe(false);
});

test("time covers every stretch of the run but not its pauses", () => {
  expect(getRunElapsedSeconds(run({ startedAtMs: 10_000, previousElapsedMs: 60_500 }), 15_400)).toBe(65);
  expect(getRunElapsedSeconds(run({ startedAtMs: null, previousElapsedMs: 60_500 }), 999_000)).toBe(60);
});

test("adds up distance in order, including along longitude", () => {
  const result = addPointsToRun(run(), [point(0, 1), point(30, 11), point(60, 21)]);
  expect(result.distanceMeters).toBeCloseTo(60, 0);
  const east = { ...point(0, 31), longitude: -75 + 100 / (111_195 * Math.cos((40 * Math.PI) / 180)) };
  expect(addPointsToRun(run({ lastPoint: point(0, 1) }), [east]).distanceMeters).toBeCloseTo(100, 0);
});

test("ignores points it can't trust", () => {
  const started = run({ startedAtMs: 10_000, lastPoint: point(0, 10) });
  const untrusted = [point(20, 5), point(20, 20, 65), point(20, 20, null), point(3, 20), point(900, 20)];
  for (const bad of untrusted) expect(addPointsToRun(started, [bad])).toBe(started);
  // A jump doesn't stop later points from counting.
  expect(addPointsToRun(started, [point(900, 20), point(30, 21)]).distanceMeters).toBeCloseTo(30, 0);
  const paused = run({ startedAtMs: null });
  expect(addPointsToRun(paused, [point(0, 20), point(30, 30)])).toBe(paused);
});

test("slow movement still counts once it adds up", () => {
  const steps = [0, 3, 6, 9, 12].map((meters, index) => point(meters, index * 3));
  expect(addPointsToRun(run(), steps).distanceMeters).toBeCloseTo(12, 0);
});

test("shows distance and pace in the exercise's unit", () => {
  const twoMiles = run({ distanceMeters: 3234.8 });
  expect(getRunDistance(twoMiles, "mi")).toBe(2.01);
  expect(getRunDistance(twoMiles, "km")).toBe(3.23);
  expect(getRunDistance(twoMiles, "m")).toBe(3235);
  expect(getRunLabels(twoMiles, "mi", 1_062_000)).toEqual({ distance: "2.01 mi", pace: "8:48 /mi" });
  expect(getRunLabels(run(), null, 5000)).toEqual({ distance: "0.00 mi", pace: null });
  expect(getRunLabels(run({ usesGps: false }), "mi", 5000)).toEqual({ distance: null, pace: null });
});

test("the Lock Screen card updates every 25 meters, and right away when the run starts, pauses or ends", () => {
  const before = run({ distanceMeters: 51 });
  expect(shouldUpdateRunCard({ ...before, distanceMeters: 74 }, before)).toBe(false);
  expect(shouldUpdateRunCard({ ...before, distanceMeters: 75 }, before)).toBe(true);
  expect(shouldUpdateRunCard({ ...before, startedAtMs: null }, before)).toBe(true);
  expect(shouldUpdateRunCard(before, null)).toBe(true);
  expect(shouldUpdateRunCard(null, before)).toBe(true);
  expect(shouldUpdateRunCard(before, before)).toBe(false);
});
