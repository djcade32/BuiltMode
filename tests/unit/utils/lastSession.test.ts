import type { Workout } from "@/functions/src/types/workout";
import { canUseLastSet, getLastSet } from "@/lib/utils/lastSession";
import type { Exercise } from "@/packages/shared/src/types/workout";

const exercise = (overrides: Partial<Exercise> = {}): Exercise => ({
  id: "current",
  exerciseId: "bench-press",
  name: "Bench Press",
  metricType: "weight_reps",
  units: "lbs",
  sets: [{ id: "a" }, { id: "b" }],
  ...overrides,
});

const year = new Date().getFullYear();
const workout = (exercises: Exercise[], day = "19") =>
  ({ sessionId: day, exercises, workoutLocalDate: `${year}-12-${day}`, completedAt: { seconds: 0, nanoseconds: 0 } }) as unknown as Workout;

const benchDay = workout([exercise({ sets: [{ id: "1", weight: 185, reps: 8 }, { id: "2", weight: 185, reps: 7 }] })]);

test("matches sets by position", () => {
  expect(getLastSet([benchDay], exercise(), 0)).toEqual({
    date: "Dec 19", summary: "185 lbs × 8", shortSummary: "185 × 8", values: { weight: 185, reps: 8 },
  });
  expect(getLastSet([benchDay], exercise(), 1)?.summary).toBe("185 lbs × 7");
});

test("shows nothing for an extra set or an exercise with no history", () => {
  expect(getLastSet([benchDay], exercise(), 2)).toBeNull();
  expect(getLastSet([], exercise(), 0)).toBeNull();
  expect(getLastSet([benchDay], exercise({ exerciseId: "back-squat" }), 0)).toBeNull();
});

test("uses the newest workout that has the same metric", () => {
  const repsOnly = workout([exercise({ metricType: "reps_only", units: null, sets: [{ id: "1", reps: 20 }] })], "22");
  const older = workout([exercise({ sets: [{ id: "1", weight: 100, reps: 5 }] })], "12");
  expect(getLastSet([repsOnly, benchDay, older], exercise(), 0)?.summary).toBe("185 lbs × 8");
});

test("shows the original numbers but doesn't offer them when the units differ", () => {
  expect(getLastSet([benchDay], exercise({ units: "kg" }), 0)).toEqual({
    date: "Dec 19", summary: "185 lbs × 8", shortSummary: "185 lbs × 8", values: null,
  });

  const carry = { exerciseId: "farmers-carry", metricType: "weight_distance" as const, units: "lbs" as const };
  const carryDay = workout([exercise({ ...carry, distanceUnit: "yd", sets: [{ id: "1", weight: 90, distanceMiles: 40 }] })]);
  expect(getLastSet([carryDay], exercise({ ...carry, distanceUnit: "m" }), 0)?.values).toBeNull();
  expect(getLastSet([carryDay], exercise({ ...carry, distanceUnit: "yd" }), 0)?.values).toEqual({
    weight: 90, distanceMiles: 40,
  });
});

test.each([
  ["reps_only", null, { reps: 12 }, "12 reps", "12"],
  ["distance", "mi", { distanceMiles: 3.1 }, "3.1 mi", "3.1"],
  ["duration", null, { durationSec: 90 }, "01:30", "01:30"],
] as const)("supports %s", (metricType, units, values, summary, shortSummary) => {
  const past = workout([exercise({ metricType, units, sets: [{ id: "1", ...values }] })]);
  expect(getLastSet([past], exercise({ metricType, units }), 0)).toMatchObject({ summary, shortSummary, values });
});

test("shows nothing for a class or a set with no numbers", () => {
  const yoga = exercise({ metricType: "completion", units: null });
  expect(getLastSet([workout([yoga])], yoga, 0)).toBeNull();
  expect(getLastSet([workout([exercise()])], exercise(), 0)).toBeNull();
});

test("can only be used when it would change today's set", () => {
  const lastSet = getLastSet([benchDay], exercise(), 0)!;
  expect(canUseLastSet(lastSet, { id: "a" })).toBe(true);
  expect(canUseLastSet(lastSet, { id: "a", weight: 185, reps: 6 })).toBe(true);
  expect(canUseLastSet(lastSet, { id: "a", weight: 185, reps: 8 })).toBe(false);
  expect(canUseLastSet(getLastSet([benchDay], exercise({ units: "kg" }), 0)!, { id: "a" })).toBe(false);
});

test("shows a run's time but copies only its distance, since today's time is a new result", () => {
  const past = workout([exercise({ metricType: "distance", units: "mi", sets: [{ id: "1", distanceMiles: 2, durationSec: 1100 }] })]);
  expect(getLastSet([past], exercise({ metricType: "distance", units: "mi" }), 0))
    .toMatchObject({ summary: "2 mi in 18:20", shortSummary: "2", values: { distanceMiles: 2 } });
  expect(getLastSet([past], exercise({ metricType: "distance", units: "mi" }), 0)?.values).not.toHaveProperty("durationSec");
});
