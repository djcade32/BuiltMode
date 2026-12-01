import { requestAppReview } from "@/services/app-review-service";
import { useAppReviewStore } from "@/stores/app-review-store";
import { usePendingAppLinkStore } from "@/stores/pending-app-link-store";
import { useUserStore } from "@/stores/user-store";
import { useWorkoutStore } from "@/stores/workout-store";
import { usePathname } from "expo-router";
import { useEffect, useState } from "react";
import { AppState } from "react-native";

export default function AppReviewPrompt({ uid }: { uid: string }) {
  const pathname = usePathname();
  const pending = useAppReviewStore((state) => state.pending);
  const user = useUserStore((state) => state.user);
  const draft = useWorkoutStore((state) => state.activeWorkoutDraft);
  const pendingLink = usePendingAppLinkStore((state) => state.pending);
  const [appState, setAppState] = useState(AppState.currentState);
  useEffect(() => {
    const subscription = AppState.addEventListener("change", setAppState);
    return () => subscription.remove();
  }, []);
  useEffect(() => {
    if (!pending) return;
    if (pending.uid !== uid) {
      useAppReviewStore.getState().clear(pending);
      return;
    }
    if (user?.uid !== uid || user.isPracticeWeek || draft || pendingLink || appState !== "active"
      || (pathname !== "/" && pathname !== "/feed")) return;
    let cancelled = false;
    const timer = setTimeout(() => { void requestAppReview(uid, () => !cancelled); }, 3000);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [uid, pending, user?.uid, user?.isPracticeWeek, draft, pendingLink, appState, pathname]);
  return null;
}
