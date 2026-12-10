import { EXERCISES } from "@/constants/exercises";
import { Exercise, ExerciseUnit, WorkoutType } from "@/packages/shared/src";
import { v4 as uuidv4 } from "uuid";

export type PrebuiltWorkoutIconName = "upperBody" | "lowerBody" | "core" | "fullBody";

type PrebuiltExercise = {
  /** Must match a name in EXERCISES so the metric type can be looked up. */
  name: string;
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
      { name: "Bench Press", sets: 4, reps: 8 },
      { name: "Barbell Row", sets: 4, reps: 8 },
      { name: "Overhead Shoulder Press", sets: 3, reps: 10 },
      { name: "Lat Pulldown", sets: 3, reps: 10 },
      { name: "Dumbbell Bicep Curl", sets: 3, reps: 12 },
      { name: "Tricep Pushdown", sets: 3, reps: 12 },
    ],
  },
  {
    id: "lower-body",
    label: "Lower Body",
    workoutName: "Lower Body",
    icon: "lowerBody",
    workoutType: "strength",
    exercises: [
      { name: "Back Squat", sets: 4, reps: 6 },
      { name: "Romanian Deadlift", sets: 3, reps: 8 },
      { name: "Bulgarian Split Squat", sets: 3, reps: 10 },
      { name: "Leg Curl", sets: 3, reps: 12 },
      { name: "Calf Raises", sets: 3, reps: 15 },
    ],
  },
  {
    id: "core",
    label: "Core",
    workoutName: "Core",
    icon: "core",
    workoutType: "strength",
    exercises: [
      { name: "Hanging Leg Raise", sets: 3, reps: 10 },
      { name: "Cable Crunch", sets: 3, reps: 12 },
      { name: "Ab Wheel Rollout", sets: 3, reps: 10 },
      { name: "Russian Twists", sets: 3, reps: 20 },
      { name: "Dead Bug", sets: 3, reps: 12 },
    ],
  },
  {
    id: "full-body",
    label: "Full Body",
    workoutName: "Full Body",
    icon: "fullBody",
    workoutType: "strength",
    exercises: [
      { name: "Back Squat", sets: 3, reps: 8 },
      { name: "Bench Press", sets: 3, reps: 8 },
      { name: "Barbell Row", sets: 3, reps: 8 },
      { name: "Overhead Shoulder Press", sets: 3, reps: 10 },
      { name: "Romanian Deadlift", sets: 3, reps: 10 },
    ],
  },
];

/**
 * Turns a prebuilt workout into builder-ready exercises.
 * Called on every tap so each loaded workout gets fresh exercise and set IDs.
 * Reps are prefilled; weight is left empty because it depends on the person.
 */
export function buildPrebuiltWorkoutExercises(workout: PrebuiltWorkout): Exercise[] {
  return workout.exercises.map(({ name, sets, reps }) => {
    const metricType = EXERCISES.find((exercise) => exercise.name === name)?.metricType ?? "weight_reps";
    // Same default units as AddExerciseSheet.
    const units: ExerciseUnit | null = metricType === "weight_reps" ? "lbs" : null;

    return {
      id: `${uuidv4()}-exercise`,
      name,
      metricType,
      units,
      sets: Array.from({ length: sets }, () => ({ id: `${uuidv4()}-set`, reps })),
    };
  });
}
