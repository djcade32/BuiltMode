import { isAppUpdateRequired, useAppVersionStore } from "@/stores/app-version-store";
import { fetchUserStats } from "@/services/user-service";
import { useAppReviewStore } from "@/stores/app-review-store";
import { usePendingAppLinkStore } from "@/stores/pending-app-link-store";
import { useUserStore } from "@/stores/user-store";
import { useWorkoutStore } from "@/stores/workout-store";
import * as StoreReview from "expo-store-review";
import { getAuth } from "firebase/auth";
import { AppState, Platform } from "react-native";

export function hasReviewCooldownElapsed(uid: string, now = Date.now()): boolean {
  const { lastAppReviewRequestedAtByUid, deviceRequestTimes } = useAppReviewStore.getState();
  const lastRequest = lastAppReviewRequestedAtByUid[uid];
  const cooldown = 90 * 86400000;
  return (lastRequest === undefined || now - lastRequest >= cooldown)
    && deviceRequestTimes.every((time) => now - time >= cooldown)
    && deviceRequestTimes.filter((time) => now - time < 365 * 86400000).length < 3;
}

export async function requestAppReview(uid: string, isScreenReady: () => boolean): Promise<boolean> {
  const opportunity = useAppReviewStore.getState().pending;
  if (!opportunity || opportunity.uid !== uid) return false;
  const canRequest = () => {
    const user = useUserStore.getState().user;
    const pending = useAppReviewStore.getState().pending;
    return Platform.OS === "ios" && AppState.currentState === "active"
      && useAppReviewStore.persist.hasHydrated()
      && getAuth().currentUser?.uid === uid && user?.uid === uid && !user.isPracticeWeek
      && !useWorkoutStore.getState().activeWorkoutDraft && !usePendingAppLinkStore.getState().pending
      && pending?.uid === uid && pending.sessionId === opportunity.sessionId
      && !useAppVersionStore.getState().promptVisible && !isAppUpdateRequired()
      && isScreenReady() && hasReviewCooldownElapsed(uid);
  };
  try {
    if (!canRequest()) return false;
    const stats = await fetchUserStats({ params: { uid } });
    if (!canRequest()) return false;
    if (!stats || !Number.isFinite(stats.totalWorkoutsLogged) || stats.totalWorkoutsLogged < 5
      || !Number.isFinite(stats.totalTargetsMet) || stats.totalTargetsMet < 1) {
      useAppReviewStore.getState().clear(opportunity);
      return false;
    }
    const available = await StoreReview.isAvailableAsync();
    if (!canRequest()) return false;
    if (!available) {
      useAppReviewStore.getState().clear(opportunity);
      return false;
    }
    // Record before calling native code: Apple does not tell us whether it displayed a prompt.
    useAppReviewStore.getState().recordRequest(uid, Date.now());
    useAppReviewStore.getState().clear(opportunity);
    await StoreReview.requestReview();
    return true;
  } catch (error) {
    console.warn("Unable to request an app review", error);
    useAppReviewStore.getState().clear(opportunity);
    return false;
  }
}
