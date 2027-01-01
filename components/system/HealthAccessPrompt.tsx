import {
  getAppleHealthWorkoutAuthorizationStatus,
  requestAppleHealthWorkoutAuthorization,
} from "@/services/apple-health-service";
import { getHealthAppName, isHealthExportPlatform } from "@/services/health-platform";
import { useAppReviewStore } from "@/stores/app-review-store";
import { useAppleHealthPreferencesStore } from "@/stores/apple-health-preferences-store";
import { useAuthStore } from "@/stores/auth-store";
import { usePendingAppLinkStore } from "@/stores/pending-app-link-store";
import { usePendingMilestoneNotificationStore } from "@/stores/pending-milestone-notification-store";
import { useWorkoutStore } from "@/stores/workout-store";
import { usePathname } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Alert, AppState } from "react-native";

// Lets Home settle, and gives pending links and notifications time to navigate away first.
const PROMPT_DELAY_MS = 2000;

/**
 * Asks once for read access from accounts that connected their health app before
 * BuiltMode could read calories and workouts. New connections already ask for both.
 */
export default function HealthAccessPrompt({ uid }: { uid: string }) {
  const pathname = usePathname();
  const needsPrompt = useAppleHealthPreferencesStore(
    (state) => state.enabledByUid[uid] === true && state.readAccessAskedByUid[uid] !== true,
  );
  const draft = useWorkoutStore((state) => state.activeWorkoutDraft);
  const pendingLink = usePendingAppLinkStore((state) => state.pending);
  const pendingMilestone = usePendingMilestoneNotificationStore((state) => state.pending);
  const pendingReview = useAppReviewStore((state) => state.pending);
  const [appState, setAppState] = useState(AppState.currentState);
  const shown = useRef(false);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", setAppState);
    return () => subscription.remove();
  }, []);

  const isBusy = !!(draft || pendingLink || pendingMilestone || pendingReview);
  const canShow =
    isHealthExportPlatform() && needsPrompt && !isBusy && appState === "active" && pathname === "/";

  useEffect(() => {
    if (!canShow || shown.current) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      const status = await getAppleHealthWorkoutAuthorizationStatus().catch(() => null);
      // Without workout access the connection is off, and reconnecting will ask for read access too.
      if (cancelled || status !== "authorized") return;
      shown.current = true;
      showPrompt(uid);
    }, PROMPT_DELAY_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [canShow, uid]);

  return null;
}

function showPrompt(uid: string) {
  const appName = getHealthAppName();
  const markAsked = () => useAppleHealthPreferencesStore.getState().markReadAccessAsked(uid);

  const requestAccess = async () => {
    if (useAuthStore.getState().user?.uid !== uid) return;
    markAsked();
    try {
      await requestAppleHealthWorkoutAuthorization();
    } catch {
      Alert.alert(
        `Unable to open ${appName}`,
        `To try again, turn ${appName} off and back on in BuiltMode Settings.`,
      );
    }
  };

  Alert.alert(
    "Track with a watch too?",
    `BuiltMode can skip saving a workout your watch already logged, so it isn’t counted twice, and show the active calories it recorded. Allow access to workouts and active calories in ${appName}.`,
    [
      { text: "Not now", style: "cancel", onPress: markAsked },
      { text: "Continue", onPress: requestAccess },
    ],
    { cancelable: false },
  );
}
