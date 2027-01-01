import { getStartingSetCount } from "@/lib/utils/startingSets";
import { getCatalogExercise } from "@/constants/exercises";

test.each(["running-treadmill", "outdoor-running", "trail-running", "tempo-running"])("%s starts with one attempt", (exerciseId) => {
  expect(getCatalogExercise(exerciseId)).toBeDefined();
  expect(getStartingSetCount({ exerciseId, metricType: "distance" })).toBe(1);
  expect(getStartingSetCount({ exerciseId, metricType: "duration" })).toBe(1);
});

test("repeated efforts and other exercises still start with three", () => {
  expect(getStartingSetCount({ exerciseId: "hill-sprints", metricType: "distance" })).toBe(3);
  expect(getStartingSetCount({ exerciseId: "bench-press", metricType: "weight_reps" })).toBe(3);
  expect(getStartingSetCount({ metricType: "distance" })).toBe(3);
});

test("a completion-only activity has one entry", () => {
  expect(getStartingSetCount({ metricType: "completion" })).toBe(1);
});
