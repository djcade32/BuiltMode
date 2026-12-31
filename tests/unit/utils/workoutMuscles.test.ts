import { buildWorkoutShareCard } from "@/lib/utils/buildWorkoutShareCard";
import { getMuscleCharts, getWorkoutMuscles } from "@/lib/utils/workoutMuscles";
import type { Exercise } from "@/packages/shared/src/types/workout";

test("adds up sets for each main muscle, most first", () => {
  const muscles = getWorkoutMuscles([
    { exerciseId: "leg-extension", setCount: 2 },
    { exerciseId: "hip-thrust", setCount: 4 },
    { exerciseId: "belt-squat", setCount: 3 },
  ]);
  // Belt squats have two main muscles, so their sets count for both.
  expect(muscles?.main).toEqual([
    { muscle: "glutes", setCount: 7 },
    { muscle: "quads", setCount: 5 },
  ]);
});

test("lists a muscle as supporting only when it is never a main muscle", () => {
  const muscles = getWorkoutMuscles([
    { exerciseId: "bench-press", setCount: 3 },
    { exerciseId: "tricep-pushdown", setCount: 3 },
  ]);
  expect(muscles?.main.map(({ muscle }) => muscle)).toEqual(["chest", "triceps"]);
  expect(muscles?.supporting).toEqual(["shoulders"]);
});

test("is null when no main muscle is known", () => {
  expect(getWorkoutMuscles([])).toBeNull();
  expect(getWorkoutMuscles([{ exerciseId: "outdoor-running", setCount: 1 }])).toBeNull();
  expect(getWorkoutMuscles([{ exerciseId: `custom:${"a".repeat(64)}`, setCount: 3 }])).toBeNull();
  expect(getWorkoutMuscles([{ exerciseId: null, setCount: 3 }])).toBeNull();
});

test("counts custom exercises whose muscles were picked", () => {
  const id = "a".repeat(64);
  const saved = { id, name: "Landmine Row", type: "strength", metricType: "weight_reps" } as const;
  const workout = [{ exerciseId: `custom:${id}`, setCount: 3 }];
  expect(getWorkoutMuscles(workout, [{ ...saved, mainMuscles: ["back"] }])?.main).toEqual([{ muscle: "back", setCount: 3 }]);
  expect(getWorkoutMuscles(workout, [saved])).toBeNull();
});

test("counts a set once per body area, even when it trains two of the area's muscles", () => {
  const muscles = getWorkoutMuscles([
    { exerciseId: "belt-squat", setCount: 3 },
    { exerciseId: "leg-extension", setCount: 2 },
    { exerciseId: "tricep-pushdown", setCount: 4 },
  ]);
  expect(muscles?.areas).toEqual([
    { area: "chest", setCount: 0 },
    { area: "shoulders", setCount: 0 },
    { area: "arms", setCount: 4 },
    { area: "legs", setCount: 5 },
    { area: "core", setCount: 0 },
    { area: "back", setCount: 0 },
  ]);
});

test("offers the radar chart only when at least three body areas were trained", () => {
  const twoAreas = [{ exerciseId: "bench-press", setCount: 3 }, { exerciseId: "tricep-pushdown", setCount: 3 }];
  const threeAreas = [...twoAreas, { exerciseId: "leg-extension", setCount: 3 }];
  expect(getMuscleCharts(getWorkoutMuscles(twoAreas)!)).toEqual(["body", "bars"]);
  expect(getMuscleCharts(getWorkoutMuscles(threeAreas)!)).toEqual(["body", "bars", "radar"]);
});

describe("on the share card", () => {
  const exercise = (values: Partial<Exercise>): Exercise => ({
    id: "e1", name: "Bench Press", metricType: "weight_reps", units: "lbs",
    sets: [{ id: "s1", reps: 10, weight: 100 }], ...values,
  });

  test("counts only logged sets", () => {
    const { muscles } = buildWorkoutShareCard({ exercises: [
      exercise({ exerciseId: "bench-press", sets: [{ id: "s1", reps: 10, weight: 100 }, { id: "s2" }] }),
      exercise({ id: "e2", name: "Leg Curl", exerciseId: "leg-curl", sets: [{ id: "s3" }] }),
    ] });
    expect(muscles?.main).toEqual([{ muscle: "chest", setCount: 1 }]);
  });

  test("matches older workouts, which have no exercise ID, by name", () => {
    expect(buildWorkoutShareCard({ exercises: [exercise({})] }).muscles?.main[0].muscle).toBe("chest");
  });

  test("leaves muscles out when none are known", () => {
    expect(buildWorkoutShareCard({ exercises: [exercise({ name: "My Own Move" })] })).not.toHaveProperty("muscles");
  });
});
