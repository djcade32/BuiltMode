import { isValidDestination } from "@/lib/utils/appLinks";
import { getSharedWorkout } from "@/services/workout-service";
import { useAuthStore } from "@/stores/auth-store";
import { usePendingAppLinkStore } from "@/stores/pending-app-link-store";
import { useUserStore } from "@/stores/user-store";
import { useWorkoutStore } from "@/stores/workout-store";
import { useRouter, useSegments } from "expo-router";
import { useCallback, useEffect, useRef } from "react";
import { Alert } from "react-native";
import Toast from "react-native-toast-message";

// Mounted only inside the accepted-terms portion of the protected layout.
export default function PendingAppLink() {
  const auth = useAuthStore();
  const profile = useUserStore();
  const { activeWorkoutDraft } = useWorkoutStore();
  const { pending, isHydrated, clear, claim } = usePendingAppLinkStore();
  const router = useRouter();
  const segments = useSegments();
  const onboarding = segments.some((segment) => segment === "(onboarding)");
  const opened = useRef<number | null>(null);

  const openSharedWorkout = useCallback(async function openWorkout(sessionId: string, receivedAt: number, uid: string) {
    // The user may sign out or tap another link while this one loads.
    const isCurrent = () => usePendingAppLinkStore.getState().pending?.receivedAt === receivedAt
      && useAuthStore.getState().user?.uid === uid;
    try {
      const workout = await getSharedWorkout(sessionId);
      if (!isCurrent()) return;
      const { activeWorkoutDraft: startedWorkout, setInitialWorkout } = useWorkoutStore.getState();
      if (startedWorkout) {
        // A workout was started while loading. Let the effect open the link once it ends.
        opened.current = null;
        return;
      }
      setInitialWorkout(workout);
      clear(receivedAt);
      // Push, so a workout the user is already building stays underneath.
      router.push("/(protected)/(tabs)/(workout)/buildWorkout", { withAnchor: true });
      Toast.show({ type: "success", text1: "Workout loaded" });
    } catch (error) {
      if (!isCurrent()) return;
      if ((error as { code?: string }).code === "functions/not-found") {
        clear(receivedAt);
        Alert.alert("Workout unavailable", "This shared workout is no longer available.");
        return;
      }
      console.warn("Unable to load shared workout", error);
      Alert.alert("Unable to load workout", "Please check your connection and try again.", [
        { text: "Cancel", style: "cancel", onPress: () => clear(receivedAt) },
        { text: "Try Again", onPress: () => void openWorkout(sessionId, receivedAt, uid) },
      ]);
    }
  }, [clear, router]);

  useEffect(() => {
    if (!isHydrated || !pending || !auth.isHydrated || !auth.isAuthenticated || !auth.user) return;
    if (!pending.ownerUid) {
      claim(auth.user.uid);
      return;
    }
    if (pending.ownerUid !== auth.user.uid || !isValidDestination(pending.destination)) {
      clear(pending.receivedAt);
      return;
    }
    if (!profile.isUserHydrated || profile.user?.uid !== auth.user.uid || onboarding || activeWorkoutDraft) return;
    if (opened.current === pending.receivedAt) return;
    opened.current = pending.receivedAt;
    if (pending.destination.type === "shared-workout") {
      void openSharedWorkout(pending.destination.sessionId, pending.receivedAt, auth.user.uid);
      return;
    }
    router.replace({ pathname: "/(protected)/(tabs)/(feed)/findFriends", params: { inviteUid: pending.destination.uid } });
  }, [isHydrated, pending, auth.isHydrated, auth.isAuthenticated, auth.user, profile.isUserHydrated, profile.user, onboarding, activeWorkoutDraft, clear, claim, router, openSharedWorkout]);
  return null;
}
