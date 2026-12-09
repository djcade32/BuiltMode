import { auth } from "@/lib/firebase";
import { getCurrentSetIndex } from "@/lib/utils/workoutProgression";
import { getWorkoutNotificationModule } from "@/modules/builtmode-workout-notification";
import type { WorkoutLiveActivityState } from "@/packages/shared/src";
import { wantsNotifications } from "@/stores/notification-preferences-store";
import { useUserStore } from "@/stores/user-store";
import { useWorkoutStore } from "@/stores/workout-store";

let queue: Promise<unknown> = Promise.resolve();
let epoch = 0;
let endedWorkoutId: string | null = null;
let lastSignature: string | null = null;
let timerSnapshot: WorkoutLiveActivityState | null = null;

function enqueue<T>(operation: () => Promise<T>): Promise<T> {
  const result = queue.then(operation, operation);
  queue = result.catch(() => {});
  return result;
}

async function dismiss() {
  lastSignature = null;
  timerSnapshot = null;
  await getWorkoutNotificationModule()?.dismiss();
}

/** Reconcile from persisted state too, including when there is no mounted workout screen. */
export function reconcileWorkoutNotification(force = false): Promise<void> {
  const requestedEpoch = epoch;
  return enqueue(async () => {
    await auth.authStateReady();
    if (requestedEpoch !== epoch) return;
    const state = useWorkoutStore.getState();
    const workout = state.activeWorkoutDraft;
    const uid = auth.currentUser?.uid;
    if (!workout || workout.status !== "active" || !workout.startedAtMs || !uid
      || workout.uid !== uid || useUserStore.getState().user?.uid !== uid
      || !wantsNotifications(uid) || endedWorkoutId === workout.sessionId) {
      await dismiss();
      return;
    }
    const exercise = workout.exercises[state.currentExerciseIndex];
    const setIndex = getCurrentSetIndex(exercise, state.workoutProgress);
    const set = exercise?.sets[setIndex];
    const snapshot = timerSnapshot?.workoutId === workout.sessionId ? timerSnapshot : null;
    const paused = snapshot?.isPaused ?? false;
    const canComplete = !state.isWorkoutComplete && !state.isLoggingWorkout && !!set;
    const text = state.isWorkoutComplete
      ? "All sets complete · Open BuiltMode to review and save"
      : `${exercise?.name ?? "Ready to train"}${set ? ` · Set ${setIndex + 1} of ${exercise.sets.length}` : ""}`;
    const payload = {
      workoutId: workout.sessionId,
      uid,
      title: workout.name || "Active workout",
      text: paused ? `${text} · Paused (${snapshot?.elapsedSeconds ?? 0}s)` : text,
      timerStartedAtMs: snapshot?.timerStartedAtMs ?? workout.startedAtMs,
      isPaused: paused,
      exerciseId: canComplete ? exercise.id : null,
      setId: canComplete ? set.id : null,
      actionLabel: set && setIndex + 1 >= exercise.sets.length ? "Finish Exercise" : "Complete Set",
    };
    const signature = JSON.stringify(payload);
    if (!force && signature === lastSignature) return;
    const shown = await getWorkoutNotificationModule()?.show(payload);
    lastSignature = shown ? signature : null;
  });
}

export const workoutLiveActivityService = {
  sync(state: WorkoutLiveActivityState): Promise<void> {
    const workout = useWorkoutStore.getState().activeWorkoutDraft;
    if (workout?.sessionId !== state.workoutId || endedWorkoutId === state.workoutId) return Promise.resolve();
    // Preserve the start timestamp across set changes instead of jittering with JS stopwatch ticks.
    if (!timerSnapshot || timerSnapshot.workoutId !== state.workoutId || timerSnapshot.isPaused !== state.isPaused) {
      timerSnapshot = state;
    }
    return reconcileWorkoutNotification();
  },
  end(): Promise<void> {
    epoch += 1;
    endedWorkoutId = useWorkoutStore.getState().activeWorkoutDraft?.sessionId ?? timerSnapshot?.workoutId ?? null;
    return enqueue(dismiss);
  },
};
