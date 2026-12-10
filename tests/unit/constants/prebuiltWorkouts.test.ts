import { EXERCISES } from "@/constants/exercises";
import { buildPrebuiltWorkoutExercises, PREBUILT_WORKOUTS } from "@/constants/prebuiltWorkouts";
import { v4 as uuidv4 } from "uuid";

// uuid is mocked globally in jest.setup.tsx; give each call a unique value here.
let uuidCounter = 0;
beforeEach(() => {
  uuidCounter = 0;
  (uuidv4 as jest.Mock).mockImplementation(() => `uuid-${++uuidCounter}`);
});

test.each(PREBUILT_WORKOUTS)("every exercise in $workoutName exists in the exercise library", (workout) => {
  const libraryIds = new Set(EXERCISES.map((exercise) => exercise.id));
  for (const exercise of workout.exercises) {
    expect(libraryIds).toContain(exercise.exerciseId);
  }
});

test("builds builder-ready exercises with prefilled reps and library metric types", () => {
  const upperBody = PREBUILT_WORKOUTS.find((workout) => workout.id === "upper-body")!;
  const [benchPress] = buildPrebuiltWorkoutExercises(upperBody);

  expect(benchPress.name).toBe("Bench Press");
  expect(benchPress.exerciseId).toBe("bench-press");
  expect(benchPress.metricType).toBe("weight_reps");
  expect(benchPress.units).toBe("lbs");
  expect(benchPress.sets).toHaveLength(4);
  expect(benchPress.sets.every((set) => set.reps === 8 && set.weight === undefined)).toBe(true);
});

test("uses no units for reps-only exercises", () => {
  const core = PREBUILT_WORKOUTS.find((workout) => workout.id === "core")!;
  const deadBug = buildPrebuiltWorkoutExercises(core).find((exercise) => exercise.name === "Dead Bug")!;

  expect(deadBug.metricType).toBe("reps_only");
  expect(deadBug.units).toBeNull();
});

test("creates new exercise and set IDs every time a workout is loaded", () => {
  const lowerBody = PREBUILT_WORKOUTS.find((workout) => workout.id === "lower-body")!;
  const firstIds = buildPrebuiltWorkoutExercises(lowerBody).flatMap((e) => [e.id, ...e.sets.map((s) => s.id)]);
  const secondIds = buildPrebuiltWorkoutExercises(lowerBody).flatMap((e) => [e.id, ...e.sets.map((s) => s.id)]);

  expect(new Set([...firstIds, ...secondIds]).size).toBe(firstIds.length + secondIds.length);
});
