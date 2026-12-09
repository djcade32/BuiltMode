import { useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import * as Haptics from "expo-haptics";
import Toast from "react-native-toast-message";
import { getTimerRemainingSeconds } from "@/lib/utils/restTimer";
import { scheduleWorkoutTimerNotification } from "@/services/notification-service";
import { playTimerBell } from "@/services/timer-audio";
import { ringsTimerBellNatively } from "@/services/widgets/native-timer-bell";
import { useWorkoutStore } from "@/stores/workout-store";

export function useWorkoutTimer() {
  const timer = useWorkoutStore((state) => state.workoutTimer);
  const draft = useWorkoutStore((state) => state.activeWorkoutDraft);
  const complete = useWorkoutStore((state) => state.isWorkoutComplete);
  const [now, setNow] = useState(Date.now);
  const announcedId = useRef(timer?.id);

  useEffect(() => {
    if (timer && (!draft || timer.workoutId !== draft.sessionId || draft.status !== "active" || complete)) {
      useWorkoutStore.getState().stopWorkoutTimer();
    }
  }, [timer, draft, complete]);

  useEffect(() => {
    if (timer?.id !== announcedId.current) {
      announcedId.current = timer?.id;
      if (timer?.kind === "rest") {
        Toast.show({ type: "success", text1: "Rest started", visibilityTime: 2000, props: { icon: "timer" } });
      }
    }
  }, [timer?.id, timer?.kind, timer?.label]);

  useEffect(() => {
    if (!timer || useWorkoutStore.getState().workoutTimer !== timer || timer.endsAtMs === null
      || timer.notificationId || getTimerRemainingSeconds(timer) === 0) return;
    void scheduleWorkoutTimerNotification({ endsAtMs: timer.endsAtMs, kind: timer.kind, label: timer.label })
      .then((notificationId) => {
        if (notificationId) useWorkoutStore.getState().attachTimerNotification(timer.id, timer.revision, notificationId);
      })
      .catch((error) => console.warn("Unable to schedule workout timer notification", error));
    // Keep valid notifications alive when navigating away; the store owns cancellation.
  }, [timer]);

  useEffect(() => {
    const refresh = (allowFeedback: boolean) => {
      const current = useWorkoutStore.getState().workoutTimer;
      const timestamp = Date.now();
      setNow(timestamp);
      if (!current || current.endsAtMs === null || getTimerRemainingSeconds(current, timestamp) > 0) return;
      useWorkoutStore.getState().finishWorkoutTimer();
      // Only ring on time. A timer that ended while the app was suspended stays quiet on return.
      if (!allowFeedback || timestamp - current.endsAtMs >= 1500) return;
      // The keep-alive audio lets this run while backgrounded or locked.
      if (!ringsTimerBellNatively(current.id)) playTimerBell();
      if (AppState.currentState === "active") {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        Toast.show({
          type: "success",
          text1: current.kind === "rest" ? "Rest complete" : "Timer complete",
          props: { icon: "timer" },
        });
      }
    };
    refresh(false);
    if (!timer || timer.endsAtMs === null) return;
    const interval = setInterval(() => refresh(true), 1000);
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") refresh(false);
    });
    return () => { clearInterval(interval); subscription.remove(); };
  }, [timer]);

  return { timer, remainingSeconds: getTimerRemainingSeconds(timer, now) };
}
