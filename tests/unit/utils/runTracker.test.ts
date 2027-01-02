import {
  addPointsToRun, getPaceSignature, getProgressFromSignature, getRunDistance, getRunElapsedSeconds, getRunLabels, isGpsRun, isTrackedRun, needsRunStart, shouldUpdateRunCard,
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

describe("the pace signature", () => {
  /** Runs 2 km north, at this speed for each 1 km half, with a GPS point every two seconds. */
  const runTwoKm = (firstSpeed: number, secondSpeed: number, start = run({ progress: [] })) => {
    const points: RunPoint[] = [];
    let seconds = 1;
    for (let meters = 0; meters <= 2000; meters += 2 * (meters < 1000 ? firstSpeed : secondSpeed)) {
      points.push(point(meters, seconds));
      seconds += 2;
    }
    return addPointsToRun(start, points);
  };

  test("is flat for a steady run", () => {
    const signature = getPaceSignature(runTwoKm(4, 4))!;
    expect(signature).toHaveLength(40);
    for (const speed of signature) expect(speed).toBeCloseTo(1, 1);
  });

  test("is higher where the run was faster", () => {
    const signature = getPaceSignature(runTwoKm(4, 5))!;
    expect(signature[5]).toBeCloseTo(0.9, 1);
    expect(signature[35]).toBeCloseTo(1.13, 1);
  });

  test("shows a stop that wasn't paused, but not a pause", () => {
    const before = addPointsToRun(run({ progress: [] }), Array.from({ length: 101 }, (_, i) => point(i * 10, i * 2)));
    const after = (startSeconds: number) => Array.from({ length: 101 }, (_, i) => point(1010 + i * 10, startSeconds + i * 2));

    const stopped = getPaceSignature(addPointsToRun(before, after(400)))!;
    expect(Math.min(...stopped)).toBeLessThan(0.3);

    const resumed = { ...before, previousElapsedMs: 200_000, startedAtMs: 400_000, lastPoint: null };
    const paused = getPaceSignature(addPointsToRun(resumed, after(400)))!;
    expect(Math.min(...paused)).toBeGreaterThan(0.9);
  });

  test("is left out for short runs and runs that weren't fully measured", () => {
    const short = addPointsToRun(run({ progress: [] }), Array.from({ length: 90 }, (_, i) => point(i * 10, i * 3)));
    expect(getPaceSignature(short)).toBeNull();
    expect(getPaceSignature(runTwoKm(4, 4, run()))).toBeNull();
    expect(getPaceSignature(run({ usesGps: false, distanceMeters: 5000 }))).toBeNull();
  });

  test("keeps few notes on a long run", () => {
    const marathon = addPointsToRun(run({ progress: [] }), Array.from({ length: 4220 }, (_, i) => point(i * 10, i * 3)));
    expect(marathon.progress!.length).toBeLessThan(400);
    expect(getPaceSignature(marathon)).toHaveLength(40);
  });

  test("survives being continued", () => {
    const signature = Array.from({ length: 40 }, (_, index) => (index < 20 ? 0.9 : 1.13));
    const progress = getProgressFromSignature(signature, 2000, 600_000);
    expect(progress.at(-1)!.meters).toBe(2000);
    expect(progress.at(-1)!.elapsedMs).toBeCloseTo(600_000);
    const rebuilt = getPaceSignature(run({ distanceMeters: 2000, progress }))!;
    rebuilt.forEach((speed, index) => expect(speed).toBeCloseTo(signature[index], 1));
  });
});
