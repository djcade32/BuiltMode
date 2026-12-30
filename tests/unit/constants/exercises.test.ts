import { EXERCISES, getAllowedMetricTypes } from "@/constants/exercises";
import { EXERCISE_ID_PATTERN, toExerciseSlug } from "@/packages/shared/src/utils/exerciseRecords";

test("every exercise has a unique, valid ID", () => {
  const ids = EXERCISES.map((exercise) => exercise.id);
  expect(new Set(ids).size).toBe(ids.length);
  for (const id of ids) expect(id).toMatch(EXERCISE_ID_PATTERN);
});

// Workouts saved before exercise IDs existed are matched by a slug of their name.
// A renamed exercise keeps its old ID, so add it here instead of changing the ID.
const RENAMED_EXERCISE_IDS = new Set<string>();

test("IDs match the name slug unless the exercise was renamed", () => {
  for (const { id, name } of EXERCISES) {
    if (!RENAMED_EXERCISE_IDS.has(id)) expect(id).toBe(toExerciseSlug(name));
  }
});

test("every exercise allows its default metric and lists each metric once", () => {
  for (const { id, metricTypes, defaultMetricType } of EXERCISES) {
    expect({ id, hasMetrics: metricTypes.length > 0 }).toEqual({ id, hasMetrics: true });
    expect({ id, unique: new Set(metricTypes).size === metricTypes.length }).toEqual({ id, unique: true });
    expect({ id, allowsDefault: metricTypes.includes(defaultMetricType) }).toEqual({ id, allowsDefault: true });
  }
});

test("allowed metrics come from the catalog, the custom exercise, or every metric", () => {
  expect(getAllowedMetricTypes({ exerciseId: "bench-press", metricType: "weight_reps" })).toEqual(["weight_reps"]);
  expect(getAllowedMetricTypes({ exerciseId: "sled-push", metricType: "weight_distance" })).toEqual([
    "weight_distance",
    "distance",
    "duration",
  ]);
  expect(getAllowedMetricTypes({ exerciseId: `custom:${"a".repeat(64)}`, metricType: "duration" })).toEqual([
    "duration",
  ]);
  expect(getAllowedMetricTypes({ metricType: "reps_only" })).toContain("weight_distance");
  expect(getAllowedMetricTypes({ exerciseId: "retired-exercise", metricType: "reps_only" })).toHaveLength(5);
});

test("every strength exercise has a main muscle", () => {
  const untagged = EXERCISES.filter(({ type, mainMuscles }) => type === "strength" && !mainMuscles?.length);
  expect(untagged.map(({ id }) => id)).toEqual([]);
});

test("no exercise lists a muscle twice, or supporting muscles without a main one", () => {
  for (const { id, mainMuscles = [], supportingMuscles = [] } of EXERCISES) {
    const muscles = [...mainMuscles, ...supportingMuscles];
    expect({ id, unique: new Set(muscles).size === muscles.length }).toEqual({ id, unique: true });
    if (supportingMuscles.length) expect({ id, hasMain: mainMuscles.length > 0 }).toEqual({ id, hasMain: true });
  }
});
