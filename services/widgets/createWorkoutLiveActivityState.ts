import { withShownReps } from "@/lib/utils/repRange";
import { getCurrentSetIndex, type WorkoutProgressSnapshot } from "@/lib/utils/workoutProgression";
import { firstLetterToUpperCase } from "@/lib/utils/string";
import type { ActiveWorkoutDraft, WorkoutLiveActivityState } from "@/packages/shared/src";

export type { WorkoutProgressSnapshot } from "@/lib/utils/workoutProgression";

type CreateWorkoutLiveActivityStateArgs = {
  workout: ActiveWorkoutDraft;
  workoutProgress: WorkoutProgressSnapshot;
  currentExerciseIndex: number;

  elapsedSeconds: number;
  nowMs: number;

  isPaused: boolean;
  isResting?: boolean;
};

export const createWorkoutLiveActivityState = ({
  workout,
  workoutProgress,
  currentExerciseIndex,
  elapsedSeconds,
  nowMs,
  isPaused,
  isResting = false,
}: CreateWorkoutLiveActivityStateArgs): WorkoutLiveActivityState => {
  const currentExercise = workout.exercises[currentExerciseIndex] ?? null;

  const totalSets = currentExercise?.sets.length ?? 0;
  const currentSetIndex = getCurrentSetIndex(currentExercise ?? undefined, workoutProgress);
  const plannedSet = currentExercise?.sets[currentSetIndex];
  const currentSet = currentExercise && plannedSet ? withShownReps(currentExercise, plannedSet) : undefined;
  const displayedSetNumber = currentSetIndex >= 0 ? currentSetIndex + 1 : totalSets;

  const safeElapsedSeconds = Math.max(0, Math.floor(elapsedSeconds));

  /*
   * Build an effective timer start point from the stopwatch's
   * current elapsed duration.
   *
   * Example:
   * now = 3:30 PM
   * elapsed = 10 minutes
   * timerStartedAtMs = 3:20 PM
   */
  const timerStartedAtMs = nowMs - safeElapsedSeconds * 1000;

  return {
    workoutId: workout.sessionId,
    workoutName: workout.name ?? `${firstLetterToUpperCase(workout.workoutType ?? "")} Workout`,

    startedAtMs: workout.startedAtMs,

    timerStartedAtMs,
    elapsedSeconds: safeElapsedSeconds,

    exerciseName: currentExercise?.name ?? null,
    setNumber: displayedSetNumber,
    totalSets,

    weight: currentSet?.weight,
    reps: currentSet?.reps,
    units: currentExercise?.units ?? null,

    isResting,
    isPaused,
  };
};
