import { EXERCISES } from "@/constants/exercises";
import { Exercise, ExerciseUnit, WorkoutType } from "@/packages/shared/src";
import { v4 as uuidv4 } from "uuid";

export type PrebuiltWorkoutIconName = "upperBody" | "lowerBody" | "core" | "fullBody";

type PrebuiltExercise = {
  /** Must match an ID in EXERCISES, which supplies the name and metric type. */
  exerciseId: string;
  sets: number;
  reps: number;
};

export type PrebuiltWorkout = {
  id: string;
  /** Short label shown on the Log screen card. */
  label: string;
  /** Full workout name loaded into the builder (shown in history and the feed). */
  workoutName: string;
  icon: PrebuiltWorkoutIconName;
  workoutType: WorkoutType;
  exercises: PrebuiltExercise[];
};

export const PREBUILT_WORKOUTS: PrebuiltWorkout[] = [
  {
    id: "upper-body",
    label: "Upper Body",
    workoutName: "Upper Body",
    icon: "upperBody",
    workoutType: "strength",
    exercises: [
      { exerciseId: "bench-press", sets: 4, reps: 8 },
      { exerciseId: "barbell-row", sets: 4, reps: 8 },
      { exerciseId: "overhead-shoulder-press", sets: 3, reps: 10 },
      { exerciseId: "lat-pulldown", sets: 3, reps: 10 },
      { exerciseId: "dumbbell-bicep-curl", sets: 3, reps: 12 },
      { exerciseId: "tricep-pushdown", sets: 3, reps: 12 },
    ],
  },
  {
    id: "lower-body",
    label: "Lower Body",
    workoutName: "Lower Body",
    icon: "lowerBody",
    workoutType: "strength",
    exercises: [
      { exerciseId: "back-squat", sets: 4, reps: 6 },
      { exerciseId: "romanian-deadlift", sets: 3, reps: 8 },
      { exerciseId: "bulgarian-split-squat", sets: 3, reps: 10 },
      { exerciseId: "leg-curl", sets: 3, reps: 12 },
      { exerciseId: "calf-raises", sets: 3, reps: 15 },
    ],
  },
  {
    id: "core",
    label: "Core",
    workoutName: "Core",
    icon: "core",
    workoutType: "strength",
    exercises: [
      { exerciseId: "hanging-leg-raise", sets: 3, reps: 10 },
      { exerciseId: "cable-crunch", sets: 3, reps: 12 },
      { exerciseId: "ab-wheel-rollout", sets: 3, reps: 10 },
      { exerciseId: "russian-twists", sets: 3, reps: 20 },
      { exerciseId: "dead-bug", sets: 3, reps: 12 },
    ],
  },
  {
    id: "full-body",
    label: "Full Body",
    workoutName: "Full Body",
    icon: "fullBody",
    workoutType: "strength",
    exercises: [
      { exerciseId: "back-squat", sets: 3, reps: 8 },
      { exerciseId: "bench-press", sets: 3, reps: 8 },
      { exerciseId: "barbell-row", sets: 3, reps: 8 },
      { exerciseId: "overhead-shoulder-press", sets: 3, reps: 10 },
      { exerciseId: "romanian-deadlift", sets: 3, reps: 10 },
    ],
  },
];

/**
 * Turns a prebuilt workout into builder-ready exercises.
 * Called on every tap so each loaded workout gets fresh exercise and set IDs.
 * Reps are prefilled; weight is left empty because it depends on the person.
 */
export function buildPrebuiltWorkoutExercises(workout: PrebuiltWorkout): Exercise[] {
  return workout.exercises.map(({ exerciseId, sets, reps }) => {
    const libraryExercise = EXERCISES.find((exercise) => exercise.id === exerciseId);
    if (!libraryExercise) throw new Error(`Prebuilt workout references unknown exercise "${exerciseId}".`);
    const { name, metricType } = libraryExercise;
    // Same default units as AddExerciseSheet.
    const units: ExerciseUnit | null = metricType === "weight_reps" ? "lbs" : null;

    return {
      id: `${uuidv4()}-exercise`,
      exerciseId,
      name,
      metricType,
      units,
      sets: Array.from({ length: sets }, () => ({ id: `${uuidv4()}-set`, reps })),
    };
  });
}
