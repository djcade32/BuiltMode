import { useEffect } from "react";
import { AppState, Platform } from "react-native";
import { onAuthStateChanged } from "firebase/auth";
import { auth } from "@/lib/firebase";
import { useWorkoutStore } from "@/stores/workout-store";
import { useUserStore } from "@/stores/user-store";
import { useNotificationPreferencesStore } from "@/stores/notification-preferences-store";

export default function WorkoutNotificationLifecycle() {
  useEffect(() => {
    if (Platform.OS !== "android") return;
    // Load the Android adapter only on Android; iOS retains its Live Activity service.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { reconcileWorkoutNotification } = require("@/services/widgets/workout-live-activity-service.android") as
      typeof import("@/services/widgets/workout-live-activity-service.android");
    const refresh = (force = false) => {
      void reconcileWorkoutNotification(force).catch((error) => console.warn("Unable to update workout notification", error));
    };
    const unsubscribeWorkout = useWorkoutStore.subscribe((state, previous) => {
      if (state.activeWorkoutDraft !== previous.activeWorkoutDraft || state.workoutProgress !== previous.workoutProgress
        || state.currentExerciseIndex !== previous.currentExerciseIndex || state.isWorkoutComplete !== previous.isWorkoutComplete
        || state.isLoggingWorkout !== previous.isLoggingWorkout) refresh();
    });
    const unsubscribeUser = useUserStore.subscribe(() => refresh());
    const unsubscribePreferences = useNotificationPreferencesStore.subscribe(() => refresh(true));
    const unsubscribeAuth = onAuthStateChanged(auth, () => refresh(true));
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") refresh(true);
    });
    refresh(true);
    return () => {
      unsubscribeWorkout();
      unsubscribeUser();
      unsubscribePreferences();
      unsubscribeAuth();
      subscription.remove();
    };
  }, []);
  return null;
}
