import {
  estimateOneRepMax,
  getBestRecordCandidates,
  getExerciseId,
  toCustomExerciseId,
  toExerciseSlug,
} from "@/packages/shared/src/utils/exerciseRecords";
import { exerciseSchema } from "@builtmode/shared/schemas/workout";

const scoreFor = (candidates: ReturnType<typeof getBestRecordCandidates>, type: string) =>
  candidates.find((candidate) => candidate.type === type);

test("slugs names the same way built-in IDs were generated", () => {
  expect(toExerciseSlug("Farmer’s Carry")).toBe("farmers-carry");
  expect(toExerciseSlug("Running (Treadmill)")).toBe("running-treadmill");
  expect(toExerciseSlug("  Low-to-High  Cable Fly ")).toBe("low-to-high-cable-fly");
});

test("prefers the stored exercise ID and falls back to the name slug", () => {
  expect(getExerciseId({ name: "Bench Press", exerciseId: "custom:" + "a".repeat(64) })).toBe("custom:" + "a".repeat(64));
  expect(getExerciseId({ name: "Bench Press" })).toBe("bench-press");
  expect(getExerciseId({ name: "💪" })).toBeNull();
});

test("the workout schema accepts catalog and custom IDs only", () => {
  const exercise = { id: "row-1", name: "Bench Press", metricType: "weight_reps", sets: [], units: "lbs" };
  expect(exerciseSchema.safeParse({ ...exercise, exerciseId: "bench-press" }).success).toBe(true);
  expect(exerciseSchema.safeParse({ ...exercise, exerciseId: toCustomExerciseId("b".repeat(64)) }).success).toBe(true);
  expect(exerciseSchema.safeParse({ ...exercise, exerciseId: "users/evil" }).success).toBe(false);
  expect(exerciseSchema.safeParse(exercise).success).toBe(true);
});

test("estimated 1RM uses Epley, with a single rep as a true max", () => {
  expect(estimateOneRepMax(100, 1)).toBe(100);
  expect(estimateOneRepMax(100, 30)).toBe(200);
});

test("best set is the highest estimated 1RM, not the heaviest weight", () => {
  const candidates = getBestRecordCandidates({
    metricType: "weight_reps",
    units: "lbs",
    sets: [
      { id: "heavy", weight: 245, reps: 1 },
      { id: "volume", weight: 225, reps: 5 },
      { id: "planned", weight: 300 },
    ],
  });

  expect(scoreFor(candidates, "maxWeight")?.set.id).toBe("heavy");
  expect(scoreFor(candidates, "bestSet")?.set.id).toBe("volume");
});

test("compares weights in kg so units cannot fake a PR", () => {
  const kg = getBestRecordCandidates({ metricType: "weight_reps", units: "kg", sets: [{ id: "a", weight: 100, reps: 1 }] });
  const lbs = getBestRecordCandidates({ metricType: "weight_reps", units: "lbs", sets: [{ id: "b", weight: 200, reps: 1 }] });
  expect(scoreFor(kg, "maxWeight")!.score).toBeGreaterThan(scoreFor(lbs, "maxWeight")!.score);
});

test("only applies record types that match the metric type", () => {
  const reps = getBestRecordCandidates({ metricType: "reps_only", units: null, sets: [{ id: "a", reps: 12 }, { id: "b", reps: 15 }] });
  expect(reps.map((candidate) => candidate.type)).toEqual(["maxReps"]);
  expect(reps[0].set.id).toBe("b");

  const distance = getBestRecordCandidates({ metricType: "distance", units: "km", sets: [{ id: "a", distanceMiles: 5 }] });
  expect(distance).toEqual([expect.objectContaining({ type: "longestDistance", score: 5000 })]);
});

test("earlier sets win ties and empty sets produce no records", () => {
  const tied = getBestRecordCandidates({ metricType: "reps_only", units: null, sets: [{ id: "first", reps: 10 }, { id: "second", reps: 10 }] });
  expect(tied[0].set.id).toBe("first");
  expect(getBestRecordCandidates({ metricType: "weight_reps", units: "lbs", sets: [{ id: "empty" }] })).toEqual([]);
});
