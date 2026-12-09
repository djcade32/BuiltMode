import { auth } from "@/lib/firebase";
import { reconcileWorkoutNotification } from "@/services/widgets/workout-live-activity-service.android";
import { wantsNotifications } from "@/stores/notification-preferences-store";
import { useUserStore } from "@/stores/user-store";
import { useWorkoutStore } from "@/stores/workout-store";

let actionQueue: Promise<unknown> = Promise.resolve();

/** Runs notification taps one at a time, in order. */
function enqueueAction(operation: () => Promise<void>): Promise<void> {
  const result = actionQueue.then(operation, operation);
  actionQueue = result.catch(() => {});
  return result;
}

/** True when the tap belongs to the signed-in account that owns the active workout. */
function isCurrentAccount(uid: string): boolean {
  const state = useWorkoutStore.getState();
  return auth.currentUser?.uid === uid && useUserStore.getState().user?.uid === uid
    && state.activeWorkoutDraft?.uid === uid && wantsNotifications(uid);
}

/** Native inputs are untrusted and may describe an already completed set or a previous account. */
export function completeSetFromNotification(input: unknown): Promise<void> {
  const operation = async () => {
    if (!input || typeof input !== "object") return;
    const data = input as Record<string, unknown>;
    if (!["uid", "workoutId", "exerciseId", "setId"].every((key) => typeof data[key] === "string" && data[key])) return;
    const { uid, workoutId, exerciseId, setId } = data as Record<string, string>;
    await auth.authStateReady();
    if (!isCurrentAccount(uid)) {
      await reconcileWorkoutNotification(true);
      return;
    }
    useWorkoutStore.getState().completeCurrentSet({ workoutId, exerciseId, setId });
    // Showing a new rest timer also starts the card's native countdown and bell.
    await reconcileWorkoutNotification(true);
  };
  return enqueueAction(operation);
}

/** Handles the rest view's -15s, +15s, and Skip. Inputs are untrusted, like Complete Set's. */
export function controlTimerFromNotification(input: unknown): Promise<void> {
  const operation = async () => {
    if (!input || typeof input !== "object") return;
    const data = input as Record<string, unknown>;
    if (!["uid", "workoutId", "timerId"].every((key) => typeof data[key] === "string" && data[key])) return;
    const { uid, workoutId, timerId } = data as Record<string, string>;
    const seconds = Number(data.seconds);
    const isAdjust = data.action === "adjust-timer" && (seconds === 15 || seconds === -15);
    if (!isAdjust && data.action !== "skip-timer") return;
    await auth.authStateReady();
    const state = useWorkoutStore.getState();
    const timer = state.workoutTimer;
    // Ignore taps on a timer that was replaced, skipped, or finished since the card was drawn.
    if (!isCurrentAccount(uid) || timer?.id !== timerId || timer.workoutId !== workoutId) {
      await reconcileWorkoutNotification(true);
      return;
    }
    if (isAdjust) state.adjustWorkoutTimer(seconds);
    else state.stopWorkoutTimer();
    await reconcileWorkoutNotification(true);
  };
  return enqueueAction(operation);
}
