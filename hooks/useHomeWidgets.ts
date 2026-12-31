import { refreshHomeWidgets } from "@/services/widgets/home-widget-service";
import { useUserStore } from "@/stores/user-store";
import { useWorkoutStore } from "@/stores/workout-store";
import { useEffect } from "react";
import { AppState } from "react-native";

/** Refreshes the Home Screen widgets when the app opens, a workout is saved, or the user's weekly plan changes. */
export function useHomeWidgets() {
  const savedWorkoutId = useWorkoutStore((state) => state.completeWorkoutResponse?.sessionId);
  // One string, so unrelated profile changes don't trigger a refresh.
  const weeklyPlan = useUserStore(({ user }) =>
    JSON.stringify([
      user?.uid,
      user?.homeTimezone,
      user?.weeklyTargetDays,
      user?.officialWeekStatus,
      user?.officialStartWeekId,
      user?.pendingWeeklyTargetDays,
      user?.pendingWeeklyTargetStartsAt,
      user?.pendingDeloadWeekStartsAt,
      user?.lastDeloadWeekStartedAt,
    ]),
  );

  useEffect(() => {
    void refreshHomeWidgets();
  }, [savedWorkoutId, weeklyPlan]);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") void refreshHomeWidgets();
    });
    return () => subscription.remove();
  }, []);
}
