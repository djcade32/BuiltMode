import { useWorkoutStore } from "@/stores/workout-store";

export const resetWorkoutStore = () => {
  useWorkoutStore.setState({
    duration: undefined,
    workoutTimer: null,
    durationSetTimer: null,
    activeRun: null,
    isLoggingWorkout: false,
    initialWorkout: null,
    activeWorkoutDraft: null,
    workoutProgress: null,
    isWorkoutComplete: false,
    currentExerciseIndex: 0,
    completeWorkoutResponse: undefined,
  });
};
