import { auth } from "@/lib/firebase";
import { scheduleWorkoutTimerNotification, ensureTimerNotificationChannel } from "@/services/notification-service";
import { reconcileWorkoutNotification } from "@/services/widgets/workout-live-activity-service.android";
import { wantsNotifications } from "@/stores/notification-preferences-store";
import { useUserStore } from "@/stores/user-store";
import { useWorkoutStore } from "@/stores/workout-store";

let actionQueue: Promise<unknown> = Promise.resolve();

/** Native inputs are untrusted and may describe an already completed set or a previous account. */
export function completeSetFromNotification(input: unknown): Promise<void> {
  const operation = async () => {
    if (!input || typeof input !== "object") return;
    const data = input as Record<string, unknown>;
    if (!["uid", "workoutId", "exerciseId", "setId"].every((key) => typeof data[key] === "string" && data[key])) return;
    const { uid, workoutId, exerciseId, setId } = data as Record<string, string>;
    await auth.authStateReady();
    const state = useWorkoutStore.getState();
    if (auth.currentUser?.uid !== uid || useUserStore.getState().user?.uid !== uid
      || state.activeWorkoutDraft?.uid !== uid || !wantsNotifications(uid)) {
      await reconcileWorkoutNotification(true);
      return;
    }
    const result = state.completeCurrentSet({ workoutId, exerciseId, setId });
    // Refresh immediately even if timer scheduling fails or the tap was stale.
    await reconcileWorkoutNotification(true);
    if (!result.completedSet) return;
    const timer = useWorkoutStore.getState().workoutTimer;
    if (!timer || timer.notificationId || timer.endsAtMs === null || timer.endsAtMs <= Date.now()) return;
    await ensureTimerNotificationChannel();
    const notificationId = await scheduleWorkoutTimerNotification({
      endsAtMs: timer.endsAtMs, kind: timer.kind, label: timer.label,
    });
    // Store attachment cancels a duplicate if the mounted timer hook scheduled first.
    if (notificationId) useWorkoutStore.getState().attachTimerNotification(timer.id, timer.revision, notificationId);
  };
  const result = actionQueue.then(operation, operation);
  actionQueue = result.catch(() => {});
  return result;
}
