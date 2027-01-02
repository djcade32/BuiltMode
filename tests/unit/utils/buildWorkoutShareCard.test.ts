import { buildWorkoutShareCard, formatShareDuration, formatShareVolume } from "@/lib/utils/buildWorkoutShareCard";
import type { Exercise } from "@/packages/shared/src/types/workout";

const exercise = (values: Partial<Exercise> = {}): Exercise => ({
  id: "e1", name: "Bench Press", metricType: "weight_reps", units: "lbs",
  sets: [{ id: "s1", reps: 10, weight: 100 }], ...values,
});
const sets = (count: number, weight = 100, reps = 10) =>
  Array.from({ length: count }, (_, index) => ({ id: `s${index}`, weight, reps }));

test("builds title, stats, rows and handle", () => {
  const card = buildWorkoutShareCard({
    name: "  Upper Body ", durationSeconds: 2520, displayDate: "Saturday, Dec 12", displayTime: "6:04 AM",
    exercises: [exercise({ sets: sets(3) }), exercise({ id: "e2", name: "Squat", sets: sets(2, 200, 5) })],
    username: "djcade32",
  });
  expect(card.title).toBe("Upper Body");
  expect(card.dateLine).toBe("Saturday, Dec 12 · 6:04 AM");
  expect(card.stats).toEqual([
    { label: "Time", value: "42", unit: "min" },
    { label: "Volume", value: "5,000", unit: "lbs" },
    { label: "Sets", value: "5" },
  ]);
  expect(card.rows.map((row) => [row.name, row.setCount])).toEqual([["Bench Press", 3], ["Squat", 2]]);
  expect(card.moreCount).toBe(0);
  expect(card.handle).toBe("@djcade32");
});

test("falls back to Workout and leaves out missing parts", () => {
  const card = buildWorkoutShareCard({ name: " ", exercises: [] });
  expect(card.title).toBe("Workout");
  expect(card.dateLine).toBeUndefined();
  expect(card.handle).toBeUndefined();
  expect(card.stats.map((stat) => stat.label)).toEqual(["Exercises", "Sets"]);
});

test("shows four rows and +N more when exercises overflow", () => {
  const exercises = Array.from({ length: 7 }, (_, index) => exercise({ id: `e${index}`, name: `Ex ${index}` }));
  const card = buildWorkoutShareCard({ exercises });
  expect(card.rows).toHaveLength(4);
  expect(card.moreCount).toBe(3);
  expect(card.stats.find((stat) => stat.label === "Sets")?.value).toBe("7");
});

test("shows all five rows when exactly five exercises fit", () => {
  const exercises = Array.from({ length: 5 }, (_, index) => exercise({ id: `e${index}` }));
  const card = buildWorkoutShareCard({ exercises });
  expect(card.rows).toHaveLength(5);
  expect(card.moreCount).toBe(0);
});

test("skips exercises and sets with nothing logged", () => {
  const card = buildWorkoutShareCard({ exercises: [
    exercise({ sets: [{ id: "1", reps: 5, weight: 100 }, { id: "2" }] }),
    exercise({ id: "e2", name: "Empty", sets: [{ id: "3" }] }),
  ] });
  expect(card.rows.map((row) => [row.name, row.setCount])).toEqual([["Bench Press", 1]]);
});

test("converts mixed units to the unit most sets used", () => {
  const card = buildWorkoutShareCard({ exercises: [
    exercise({ units: "kg", sets: sets(2, 100, 1) }),
    exercise({ id: "e2", units: "lbs", sets: sets(1, 220.462, 1) }),
  ] });
  expect(card.stats.find((stat) => stat.label === "Volume")).toEqual({ label: "Volume", value: "300", unit: "kg" });
});

test("uses legacy per-set units when the exercise has none", () => {
  const card = buildWorkoutShareCard({ exercises: [exercise({ units: null, sets: [{ id: "1", weight: 50, reps: 10, weightUnit: "kg" }] })] });
  expect(card.stats.find((stat) => stat.label === "Volume")?.unit).toBe("kg");
});

test("replaces volume with reps, then calories, for workouts without weight", () => {
  const pushUps = exercise({ metricType: "reps_only", units: null, sets: [{ id: "1", reps: 20 }, { id: "2", reps: 15 }] });
  expect(buildWorkoutShareCard({ exercises: [pushUps] }).stats[0]).toEqual({ label: "Reps", value: "35" });
  const row = exercise({ metricType: "calories", units: null, sets: [{ id: "1", calories: 40 }] });
  expect(buildWorkoutShareCard({ exercises: [row] }).stats[0]).toEqual({ label: "Calories", value: "40", unit: "cal" });
  const run = exercise({ metricType: "distance", units: "mi", sets: [{ id: "1", distanceMiles: 3, durationSec: 1500 }] });
  expect(buildWorkoutShareCard({ exercises: [run] }).stats[0]).toEqual({ label: "Exercises", value: "1" });
});

test("keeps superset partners together and marks them", () => {
  const card = buildWorkoutShareCard({ exercises: [
    exercise({ id: "a", supersetId: "ss" }), exercise({ id: "b", name: "Row", supersetId: "ss" }), exercise({ id: "c", name: "Curl" }),
  ] });
  expect(card.rows.map((row) => row.supersetId)).toEqual(["ss", "ss", undefined]);
});

test("marks PRs by catalog ID, or by name for older exercises", () => {
  const card = buildWorkoutShareCard({
    exercises: [exercise({ exerciseId: "bench" }), exercise({ id: "e2", name: "Squat" }), exercise({ id: "e3", name: "Curl", exerciseId: "curl" })],
    newRecords: [{ exerciseId: "bench", name: "Bench Press", recordType: "maxWeight" }, { exerciseId: "squat", name: "squat", recordType: "bestSet" }],
  });
  expect(card.rows.map((row) => row.isPR)).toEqual([true, true, false]);
});

test("formats durations and large volumes", () => {
  expect(formatShareDuration(59)).toEqual({ label: "Time", value: "1", unit: "min" });
  expect(formatShareDuration(3900)).toEqual({ label: "Time", value: "1:05", unit: "hr" });
  expect(formatShareVolume(99_999)).toBe("99,999");
  expect(formatShareVolume(123_456)).toBe("123.5k");
});

describe("weekly target", () => {
  const week = { kind: "official" as const, activeDays: 4, targetDays: 4, streakWeeks: 6, weekId: "2026-12-07" };
  const build = (values: Partial<typeof week> = {}) => buildWorkoutShareCard({
    name: "Lower Body", displayDate: "Saturday, Dec 12", exercises: [], week: { ...week, ...values },
  }).target;

  test("is set when the workout reaches the target", () => {
    expect(build()).toEqual({
      days: 4, streakWeeks: 6, weekLine: "Week of Dec 7", finishLine: "Finished with Lower Body · Saturday, Dec 12",
    });
  });
  test.each([["before the target", 3], ["on extra days past it", 5]])("is left out %s", (_when, activeDays) => {
    expect(build({ activeDays })).toBeUndefined();
  });
  test("is left out in a practice week", () => {
    expect(buildWorkoutShareCard({ exercises: [], week: { kind: "practice" } }).target).toBeUndefined();
  });
});

test("a class on its own is shown without a set count, and never adds to other exercises' sets", () => {
  const yoga = exercise({ id: "yoga", name: "Yoga", metricType: "completion", units: null, sets: [{ id: "y1" }] });
  const alone = buildWorkoutShareCard({ exercises: [yoga] });
  expect(alone.rows.map((row) => row.name)).toEqual(["Yoga"]);
  expect(alone.stats).toEqual([{ label: "Exercises", value: "1" }]);

  const mixed = buildWorkoutShareCard({ exercises: [exercise({ sets: sets(3) }), yoga] });
  expect(mixed.rows).toHaveLength(2);
  expect(mixed.stats).toContainEqual({ label: "Sets", value: "3" });
});

describe("the run image", () => {
  const signature = Array(40).fill(1);
  const outdoorRun = (values: Partial<Exercise> = {}) =>
    exercise({ name: "Outdoor Running", exerciseId: "outdoor-running", metricType: "distance", units: "mi", ...values });
  const getRun = (...exercises: Exercise[]) => buildWorkoutShareCard({ exercises }).run;

  test("shows the longest GPS run, not the total", () => {
    expect(getRun(outdoorRun({ sets: [
      { id: "1", distanceMiles: 1, durationSec: 600, paceSignature: signature },
      { id: "2", distanceMiles: 3.11, durationSec: 1531, paceSignature: signature },
      { id: "3", distanceMiles: 5, durationSec: 2500 },
    ] }))).toEqual({
      distance: "3.11", unit: "MILES", paceSignature: signature,
      stats: [{ label: "PACE /MI", value: "8:12" }, { label: "TIME", value: "25:31" }],
    });
  });

  test("adds up runs without pace bars, in the first run's unit", () => {
    const treadmill = outdoorRun({ exerciseId: "running-treadmill", units: "km", sets: [{ id: "1", distanceMiles: 2, durationSec: 600 }] });
    const typedIn = outdoorRun({ id: "e2", units: "m", sets: [{ id: "2", distanceMiles: 3000, durationSec: 900 }] });
    expect(getRun(treadmill, typedIn)).toEqual({
      distance: "5", unit: "KILOMETERS", stats: [{ label: "PACE /KM", value: "5:00" }, { label: "TIME", value: "25:00" }],
    });
  });

  test("leaves out pace and time when a run has no time", () => {
    const run = getRun(outdoorRun({ sets: [{ id: "1", distanceMiles: 1, durationSec: 600 }, { id: "2", distanceMiles: 1 }] }));
    expect(run).toMatchObject({ distance: "2", stats: [] });
    expect(getRun(outdoorRun({ sets: [{ id: "1", distanceMiles: 1 }] }))?.unit).toBe("MILE");
  });

  test("is left out without a run", () => {
    expect(getRun(exercise())).toBeUndefined();
    expect(getRun(outdoorRun({ exerciseId: "cycling" }))).toBeUndefined();
    expect(getRun(outdoorRun({ sets: [{ id: "1" }] }))).toBeUndefined();
  });
});
