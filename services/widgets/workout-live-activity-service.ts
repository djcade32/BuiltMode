import { getRunElapsedSeconds, getRunLabels, isRunOnSet, needsRunStart, shouldUpdateRunCard } from "@/lib/utils/runTracker";
import { getCurrentSetIndex } from "@/lib/utils/workoutProgression";
import type { Exercise, WorkoutLiveActivityState } from "@/packages/shared/src";
import { CompleteCurrentSetPayload, useWorkoutStore } from "@/stores/workout-store";
import { getWorkoutWidgetLogoUri } from "@/widgets/getWorkoutWidgetLogoUri";
import WorkoutLiveActivity, { WorkoutLiveActivityProps } from "@/widgets/WorkoutLiveActivity";
import { addUserInteractionListener } from "expo-widgets";
import { Platform } from "react-native";

type WorkoutLiveActivityInstance = ReturnType<typeof WorkoutLiveActivity.start>;
type UserInteractionSubscription = ReturnType<typeof addUserInteractionListener>;

export interface WorkoutLiveActivityService {
  sync(state: WorkoutLiveActivityState): Promise<void>;
  end(): Promise<void>;
}

const COMPLETE_CURRENT_SET_ACTION = "builtmode.complete-current-set";
// Timer buttons in the rest view. Format: action|workoutId|timerId[|seconds].
const ADJUST_TIMER_ACTION = "builtmode.adjust-timer";
const SKIP_TIMER_ACTION = "builtmode.skip-timer";
// Run view buttons. Format: action|workoutId|setId.
const PAUSE_RUN_ACTION = "builtmode.pause-run";
const RESUME_RUN_ACTION = "builtmode.resume-run";
const TIMER_ADJUSTMENTS = [-15, 15];
/** Opened by a Dynamic Island tap. Must match a screen in app/, or the user lands on "not found". */
const ACTIVE_WORKOUT_URL = "builtmode://activeWorkout";

let activeInstance: WorkoutLiveActivityInstance | null = null;
let activeWorkoutId: string | null = null;
let logoUriPromise: Promise<string> | null = null;
let lastPayloadSignature: string | null = null;
let lastSyncedState: WorkoutLiveActivityState | null = null;
let operationEpoch = 0;
let endedWorkoutId: string | null = null;
let recoveryWorkoutId: string | null = null;
let suppressedWorkoutId: string | null = null;
let userInteractionSubscription: UserInteractionSubscription | null = null;
let unsubscribeFromTimer: (() => void) | null = null;

/*
 * Serializes native activity operations.
 *
 * This prevents a rapid set completion, exercise change, and pause event
 * from racing against one another.
 */
let operationQueue: Promise<void> = Promise.resolve();

const enqueueOperation = <T>(operation: () => Promise<T>): Promise<T> => {
  const result = operationQueue.then(operation, operation);

  operationQueue = result.then(
    () => undefined,
    () => undefined,
  );

  return result;
};

const getLogoUri = (): Promise<string> => {
  if (!logoUriPromise) {
    logoUriPromise = getWorkoutWidgetLogoUri().catch((error) => {
      logoUriPromise = null;
      throw error;
    });
  }

  return logoUriPromise;
};

const parseCompleteCurrentSetTarget = (target: string): CompleteCurrentSetPayload | null => {
  const [action, encodedWorkoutId, encodedExerciseId, encodedSetId, ...extraParts] = target.split("|");

  if (
    action !== COMPLETE_CURRENT_SET_ACTION ||
    !encodedWorkoutId ||
    !encodedExerciseId ||
    !encodedSetId ||
    extraParts.length > 0
  ) {
    return null;
  }

  try {
    return {
      workoutId: decodeURIComponent(encodedWorkoutId),
      exerciseId: decodeURIComponent(encodedExerciseId),
      setId: decodeURIComponent(encodedSetId),
    };
  } catch {
    return null;
  }
};

/** The timer started on the current timed set. A timer on any other set is ignored. */
const getSetTimerProps = (exerciseId?: string, setId?: string) => {
  const timer = useWorkoutStore.getState().durationSetTimer;
  const isCurrentSet = !!timer && timer.exerciseId === exerciseId && timer.setId === setId;
  return {
    setTimerEndsAtMs: isCurrentSet && timer.status === "running" ? timer.expiresAtMs : null,
    setTimerPausedSeconds:
      isCurrentSet && timer.status === "paused" ? (timer.pausedRemainingSeconds ?? timer.durationSeconds) : null,
  };
};

/** The run being timed on the current set. */
const getRunProps = (exercise?: Exercise, setId?: string) => {
  const run = useWorkoutStore.getState().activeRun;
  if (!exercise || !isRunOnSet(run, exercise.id, setId)) {
    return { runStartedAtMs: null, runPausedSeconds: null, runDistance: null, runPace: null };
  }
  const { distance, pace } = getRunLabels(run, exercise.units);
  return {
    // Shifted by the time before any pause, so the native clock shows the full run time.
    runStartedAtMs: run.startedAtMs === null ? null : run.startedAtMs - run.previousElapsedMs,
    runPausedSeconds: run.startedAtMs === null ? getRunElapsedSeconds(run) : null,
    runDistance: distance,
    runPace: pace,
  };
};

const createWidgetProps = async (state: WorkoutLiveActivityState): Promise<WorkoutLiveActivityProps> => {
  const logoUri = await getLogoUri();
  const workoutState = useWorkoutStore.getState();
  const activeWorkoutDraft = workoutState.activeWorkoutDraft;
  const timer = workoutState.workoutTimer;
  const timerProps = {
    timerId: timer?.id ?? null,
    timerKind: timer?.kind ?? null,
    timerEndsAtMs: timer?.endsAtMs ?? null,
    timerPausedSeconds: timer?.pausedSeconds ?? 0,
    timerTotalSeconds: timer?.totalSeconds ?? null,
  };

  if (!activeWorkoutDraft || activeWorkoutDraft.sessionId !== state.workoutId) {
    return {
      ...state,
      ...timerProps,
      exerciseNumber: 0,
      totalExercises: 0,
      isWorkoutComplete: false,
      currentExerciseId: null,
      currentSetId: null,
      canCompleteCurrentSet: false,
      needsRunStart: false,
      isCompletionOnly: false,
      ...getSetTimerProps(),
      ...getRunProps(),
      logoUri,
    };
  }

  const totalExercises = activeWorkoutDraft.exercises.length;
  const currentExercise = activeWorkoutDraft.exercises[workoutState.currentExerciseIndex];
  const currentSetIndex = getCurrentSetIndex(currentExercise, workoutState.workoutProgress);
  const currentSet = currentExercise?.sets[currentSetIndex];
  const isRunNotStarted = needsRunStart(currentExercise, currentSet, workoutState.activeRun);

  return {
    ...state,
    exerciseName: currentExercise?.name ?? null,
    exerciseNumber: currentExercise ? workoutState.currentExerciseIndex + 1 : 0,
    totalExercises,
    isWorkoutComplete: workoutState.isWorkoutComplete,
    setNumber: currentSetIndex >= 0 ? currentSetIndex + 1 : (currentExercise?.sets.length ?? 0),
    totalSets: currentExercise?.sets.length ?? 0,
    weight: currentSet?.weight,
    reps: currentSet?.reps,
    // A run can have a time too, but the Lock Screen shows its distance.
    durationSeconds: currentExercise?.metricType === "distance" ? undefined : currentSet?.durationSec,
    distance: currentSet?.distanceMiles,
    // Weight + distance keeps its distance unit apart from `units`, which holds the weight unit.
    distanceUnit: currentExercise?.distanceUnit ?? currentSet?.distanceUnit,
    currentExerciseId: currentExercise?.id ?? null,
    currentSetId: currentSet?.id ?? null,
    canCompleteCurrentSet: Boolean(currentExercise && currentSet) && !isRunNotStarted,
    needsRunStart: isRunNotStarted,
    isCompletionOnly: currentExercise?.metricType === "completion",
    ...timerProps,
    ...getSetTimerProps(currentExercise?.id, currentSet?.id),
    ...getRunProps(currentExercise, currentSet?.id),
    logoUri,
  };
};

const getPayloadSignature = (props: WorkoutLiveActivityProps): string => JSON.stringify(props);

const clearCachedActivity = () => {
  activeInstance = null;
  activeWorkoutId = null;
  lastPayloadSignature = null;
  lastSyncedState = null;
};

const endInstances = async (instances: WorkoutLiveActivityInstance[]): Promise<void> => {
  await Promise.allSettled(instances.map((instance) => instance.end("immediate")));
};

const endInternal = async (): Promise<void> => {
  const instances = activeInstance ? [activeInstance] : WorkoutLiveActivity.getInstances();

  if (instances.length > 0) {
    await endInstances(instances);
  }

  clearCachedActivity();
};

const ensureActivity = async (
  state: WorkoutLiveActivityState,
  props: WorkoutLiveActivityProps,
): Promise<WorkoutLiveActivityInstance> => {
  if (activeInstance && activeWorkoutId === state.workoutId) {
    return activeInstance;
  }

  /*
   * A different workout was started while an old activity
   * was still cached.
   */
  if (activeInstance && activeWorkoutId && activeWorkoutId !== state.workoutId) {
    await endInternal();
  }

  /*
   * Recover an activity after the app process or screen remounts.
   *
   * BuiltMode only permits one active workout, so the first
   * existing WorkoutLiveActivity is the one we recover.
   */
  const existingActivities = WorkoutLiveActivity.getInstances();

  if (existingActivities.length > 0) {
    const [existingActivity, ...duplicateActivities] = existingActivities;

    activeInstance = existingActivity;
    activeWorkoutId = state.workoutId;

    /*
     * Force one synchronization after recovery because the service
     * does not know which payload the extension currently displays.
     */
    lastPayloadSignature = null;

    if (duplicateActivities.length > 0) {
      await endInstances(duplicateActivities);
    }

    return existingActivity;
  }
  const instance = WorkoutLiveActivity.start(props, ACTIVE_WORKOUT_URL);

  activeInstance = instance;
  activeWorkoutId = state.workoutId;
  lastPayloadSignature = getPayloadSignature(props);

  console.log("Workout Live Activity started:", state.workoutId);

  return instance;
};

const isMissingActivity = (error: unknown): boolean => {
  const message = error instanceof Error ? error.message : String(error);
  return message.includes("LiveActivityNotFoundException") || message.includes("Can't find live activity with id:");
};

const sync = async (state: WorkoutLiveActivityState): Promise<void> => {
  if (Platform.OS !== "ios") return;
  const epoch = operationEpoch;
  const isCurrent = () => {
    const draft = useWorkoutStore.getState().activeWorkoutDraft;
    return epoch === operationEpoch && draft?.sessionId === state.workoutId
      && draft.status === "active" && endedWorkoutId !== state.workoutId
      && suppressedWorkoutId !== state.workoutId;
  };
  ensureUserInteractionListener();
  ensureTimerSubscription();
  return enqueueOperation(async () => {
    if (!isCurrent()) return;
    const props = await createWidgetProps(state);
    if (!isCurrent()) return;
    const instance = await ensureActivity(state, props);
    lastSyncedState = state;
    const nextSignature = getPayloadSignature(props);
    if (nextSignature === lastPayloadSignature || !isCurrent()) return;
    try {
      await instance.update(props);
      lastPayloadSignature = nextSignature;
    } catch (error) {
      if (!isMissingActivity(error)) throw error;
      clearCachedActivity();
      if (!isCurrent()) return;
      // iOS may dismiss/end an activity independently. Recover once per workout,
      // then stop retrying if iOS removes it again instead of spamming updates.
      if (recoveryWorkoutId === state.workoutId) {
        suppressedWorkoutId = state.workoutId;
        return;
      }
      recoveryWorkoutId = state.workoutId;
      await ensureActivity(state, props);
      lastSyncedState = state;
    }
  });
};

/**
 * Handles the rest view's -15s, +15s, and Skip buttons. Returns false when the
 * target is not a timer action. A tap on a timer that has since been replaced
 * or finished is ignored. The store's timer subscription then resyncs the view.
 */
const handleTimerAction = (target: string): boolean => {
  let parts: string[];
  try {
    parts = target.split("|").map(decodeURIComponent);
  } catch {
    return false;
  }

  const [action, workoutId, timerId, seconds, ...extraParts] = parts;
  if (action !== ADJUST_TIMER_ACTION && action !== SKIP_TIMER_ACTION) return false;

  const workoutState = useWorkoutStore.getState();
  const timer = workoutState.workoutTimer;
  if (!timer || timer.workoutId !== workoutId || timer.id !== timerId || extraParts.length > 0) {
    console.warn("Ignored stale Workout Live Activity timer action:", target);
    return true;
  }

  if (action === SKIP_TIMER_ACTION && seconds === undefined) {
    workoutState.stopWorkoutTimer();
  } else if (action === ADJUST_TIMER_ACTION && TIMER_ADJUSTMENTS.includes(Number(seconds))) {
    workoutState.adjustWorkoutTimer(Number(seconds));
  }

  return true;
};

/**
 * Handles the run view's Pause and Resume buttons. Returns false when the target
 * is not a run action. A tap on a run that has since finished is ignored.
 */
const handleRunAction = (target: string): boolean => {
  const [action, workoutId, setId] = target.split("|");
  if (action !== PAUSE_RUN_ACTION && action !== RESUME_RUN_ACTION) return false;

  const workoutState = useWorkoutStore.getState();
  const isCurrentRun =
    workoutId === encodeURIComponent(workoutState.activeWorkoutDraft?.sessionId ?? "") &&
    setId === encodeURIComponent(workoutState.activeRun?.setId ?? "");
  if (!isCurrentRun) {
    console.warn("Ignored stale Workout Live Activity run action:", target);
  } else if (action === PAUSE_RUN_ACTION) {
    workoutState.pauseRun();
  } else {
    workoutState.resumeRun();
  }

  return true;
};

const handleUserInteraction = (target: string) => {
  if (handleTimerAction(target) || handleRunAction(target)) {
    return;
  }

  const completionAction = parseCompleteCurrentSetTarget(target);

  if (!completionAction) {
    return;
  }

  const result = useWorkoutStore.getState().completeCurrentSet(completionAction);

  if (!result.completedSet) {
    console.warn("Ignored stale Workout Live Activity action:", completionAction);
    return;
  }

  console.log("Workout Live Activity set completed:", {
    ...completionAction,
    completedExercise: result.completedExercise,
    completedWorkout: result.completedWorkout,
  });

  /*
   * The mounted hook will also sync after Zustand updates. Triggering a
   * service-level sync here makes the Live Activity advance immediately,
   * while the payload signature prevents a duplicate native update.
   */
  if (lastSyncedState) {
    void sync(lastSyncedState).catch((error) => {
      console.error("Failed to sync after Workout Live Activity interaction:", error);
    });
  }
};

function ensureUserInteractionListener(): void {
  if (Platform.OS !== "ios" || userInteractionSubscription) {
    return;
  }

  userInteractionSubscription = addUserInteractionListener((event) => {
    handleUserInteraction(event.target);
  });
}

/*
 * Starting, adjusting, pausing, or finishing a timer or run changes only the store,
 * not the hook's inputs, so resync the last state whenever either one changes.
 * The payload signature skips the update if nothing visible changed.
 */
function ensureTimerSubscription(): void {
  if (Platform.OS !== "ios" || unsubscribeFromTimer) {
    return;
  }

  unsubscribeFromTimer = useWorkoutStore.subscribe((current, previous) => {
    const hasTimerChanged =
      current.workoutTimer !== previous.workoutTimer ||
      current.durationSetTimer !== previous.durationSetTimer ||
      shouldUpdateRunCard(current.activeRun, previous.activeRun);
    if (!hasTimerChanged || !lastSyncedState) return;
    void sync(lastSyncedState).catch((error) => {
      console.error("Failed to sync Workout Live Activity timer:", error);
    });
  });
}

const end = async (): Promise<void> => {
  if (Platform.OS !== "ios") {
    return;
  }

  // Invalidate pending syncs immediately, before the queued native end runs.
  operationEpoch += 1;
  endedWorkoutId = useWorkoutStore.getState().activeWorkoutDraft?.sessionId ?? activeWorkoutId;
  return enqueueOperation(async () => {
    await endInternal();

    console.log("Workout Live Activity ended");
  });
};

/*
 * Register as soon as this service is imported so an interaction that wakes
 * the app can be handled before the Active Workout screen finishes mounting.
 */
ensureUserInteractionListener();

export const workoutLiveActivityService: WorkoutLiveActivityService = {
  sync,
  end,
};
