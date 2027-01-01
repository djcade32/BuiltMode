import {
  getDefaultUnits,
  normalizeExerciseUnits,
  withExerciseUnit,
  withMetricType,
} from "@/packages/shared/src/utils/exerciseUnits";

test("each metric starts with its default units", () => {
  expect(getDefaultUnits("weight_reps")).toEqual({ units: "lbs" });
  expect(getDefaultUnits("weight_distance")).toEqual({ units: "lbs", distanceUnit: "yd" });
  expect(getDefaultUnits("distance")).toEqual({ units: "mi" });
  expect(getDefaultUnits("reps_only")).toEqual({ units: null });
});

test("switching metrics resets units and drops a stale distance unit", () => {
  const sledPush = { metricType: "weight_distance" as const, units: "kg" as const, distanceUnit: "m" as const };
  const asDistance = withMetricType(sledPush, "distance");
  expect(asDistance).toEqual({ metricType: "distance", units: "mi" });
  expect("distanceUnit" in asDistance).toBe(false);
  expect(withMetricType({ metricType: "distance" as const }, "weight_distance")).toEqual({
    metricType: "weight_distance",
    units: "lbs",
    distanceUnit: "yd",
  });
});

test("weight + distance stores a distance unit apart from its weight unit", () => {
  const sledPush = { metricType: "weight_distance" as const, units: "lbs" as const, distanceUnit: "yd" as const };
  expect(withExerciseUnit(sledPush, "m")).toEqual({ ...sledPush, distanceUnit: "m" });
  expect(withExerciseUnit(sledPush, "kg")).toEqual({ ...sledPush, units: "kg" });
  expect(withExerciseUnit({ metricType: "distance" as const, units: "mi" }, "km")).toEqual({
    metricType: "distance",
    units: "km",
  });
});

test("a weight + distance exercise missing its distance unit gets yards", () => {
  expect(normalizeExerciseUnits({ metricType: "weight_distance", sets: [] })).toEqual({
    metricType: "weight_distance",
    sets: [],
    units: "lbs",
    distanceUnit: "yd",
  });
  expect(normalizeExerciseUnits({ metricType: "weight_distance", units: "kg", distanceUnit: "m", sets: [] })).toEqual({
    metricType: "weight_distance",
    sets: [],
    units: "kg",
    distanceUnit: "m",
  });
});

test("switching metrics keeps a rep range only when the new metric counts reps", () => {
  const bench = { metricType: "weight_reps" as const, repRange: { min: 8, max: 12 } };
  expect(withMetricType(bench, "reps_only").repRange).toEqual({ min: 8, max: 12 });
  expect("repRange" in withMetricType(bench, "duration")).toBe(false);
});
