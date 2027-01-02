import { auth } from "@/lib/firebase";
import { getRunElapsedSeconds, getRunLabels, isRunOnSet, needsRunStart, shouldUpdateRunCard, type ActiveRun } from "@/lib/utils/runTracker";
import { getCurrentSetIndex } from "@/lib/utils/workoutProgression";
import { setNativeTimerBell } from "@/services/widgets/native-timer-bell";
import { getWorkoutNotificationModule, type WorkoutNotificationTimer } from "@/modules/builtmode-workout-notification";
import { durationTimeString } from "@/lib/utils/time";
import type { ActiveWorkoutDraft, Exercise, ExerciseSet, WorkoutLiveActivityState } from "@/packages/shared/src";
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

function formatSetTarget(set: ExerciseSet, units: string | null | undefined): string | null {
  if (set.weight != null && set.reps != null) return `${set.weight} ${units ?? "lbs"} × ${set.reps}`;
  if (set.reps != null) return `${set.reps} reps`;
  return null;
}

/**
 * The rest view, shown instead of the exercise view while a rest or manual
 * timer runs. Native code switches back to the exercise view when it ends.
 */
function getTimerView(workout: ActiveWorkoutDraft, nextText: string): WorkoutNotificationTimer | null {
  const state = useWorkoutStore.getState();
  const timer = state.workoutTimer;
  if (!timer || timer.workoutId !== workout.sessionId || state.isWorkoutComplete) return null;
  const exercise = workout.exercises[state.currentExerciseIndex];
  const kindLabel = timer.kind === "rest" ? "Rest" : "Timer";
  return {
    timerId: timer.id,
    endsAtMs: timer.endsAtMs,
    pausedSeconds: timer.pausedSeconds,
    totalSeconds: timer.totalSeconds ?? null,
    title: exercise ? `${kindLabel} · ${exercise.name}` : kindLabel,
    text: nextText,
  };
}

/**
 * The run being timed, shown with its own clock instead of the workout's. It has
 * no button, because finishing the set would skip saving the run.
 */
function getRunView(run: ActiveRun, exercise: Exercise) {
  const { distance, pace } = getRunLabels(run, exercise.units);
  const isPaused = run.startedAtMs === null;
  const pausedText = isPaused ? `Paused at ${durationTimeString(getRunElapsedSeconds(run))}` : null;
  return {
    text: [exercise.name, distance, pace, pausedText].filter(Boolean).join(" · "),
    // Counting from a start shifted by any earlier time shows the full run time.
    timerStartedAtMs: (run.startedAtMs ?? 0) - run.previousElapsedMs,
    isPaused,
    exerciseId: null,
    setId: null,
  };
}

async function dismiss() {
  lastSignature = null;
  timerSnapshot = null;
  setNativeTimerBell(null);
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
    const isRunNotStarted = needsRunStart(exercise, set, state.activeRun);
    const canComplete = !state.isWorkoutComplete && !state.isLoggingWorkout && !!set && !isRunNotStarted;
    const isCompletionOnly = exercise?.metricType === "completion";
    const text = state.isWorkoutComplete
      ? "All sets complete · Open BuiltMode to review and save"
      : isRunNotStarted
      ? `${exercise.name} · Open BuiltMode to start your run`
      : `${exercise?.name ?? "Ready to train"}${set && !isCompletionOnly ? ` · Set ${setIndex + 1} of ${exercise.sets.length}` : ""}`;
    const payload = {
      workoutId: workout.sessionId,
      uid,
      title: workout.name || "Active workout",
      text: paused ? `${text} · Paused (${snapshot?.elapsedSeconds ?? 0}s)` : text,
      timerStartedAtMs: snapshot?.timerStartedAtMs ?? workout.startedAtMs,
      isPaused: paused,
      exerciseId: canComplete ? exercise.id : null,
      setId: canComplete ? set.id : null,
      actionLabel: isCompletionOnly ? "Finish Activity" : set && setIndex + 1 >= exercise.sets.length ? "Finish Exercise" : "Complete Set",
    };
    const target = set ? formatSetTarget(set, exercise.units) : null;
    const nextText = set && !isCompletionOnly
      ? `Next: Set ${setIndex + 1} of ${exercise.sets.length}${target ? ` · ${target}` : ""}`
      : text;
    const run = exercise && isRunOnSet(state.activeRun, exercise.id, set?.id) ? state.activeRun : null;
    const payloadWithTimer = run && exercise
      ? { ...payload, ...getRunView(run, exercise), timer: null }
      : { ...payload, timer: getTimerView(workout, nextText) };
    const signature = JSON.stringify(payloadWithTimer);
    if (!force && signature === lastSignature) return;
    const shown = await getWorkoutNotificationModule()?.show(payloadWithTimer);
    lastSignature = shown ? signature : null;
    const timer = payloadWithTimer.timer;
    setNativeTimerBell(shown && timer?.endsAtMs != null ? timer.timerId : null);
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

/*
 * Starting, adjusting, pausing, skipping, or finishing a timer or run only changes
 * the store, so refresh the card whenever either one changes.
 */
useWorkoutStore.subscribe((current, previous) => {
  if (current.workoutTimer === previous.workoutTimer && !shouldUpdateRunCard(current.activeRun, previous.activeRun)) return;
  void reconcileWorkoutNotification().catch((error) => {
    console.error("Failed to refresh the workout notification timer:", error);
  });
});
