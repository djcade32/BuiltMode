import { useEffect } from "react";
import { useRouter, useSegments } from "expo-router";
import { useAuthStore } from "@/stores/auth-store";
import { useUserStore } from "@/stores/user-store";
import { useWorkoutStore } from "@/stores/workout-store";
import { usePendingMilestoneNotificationStore } from "@/stores/pending-milestone-notification-store";

export default function PendingMilestoneNotification() {
  const auth = useAuthStore();
  const profile = useUserStore();
  const { activeWorkoutDraft } = useWorkoutStore();
  const { pending, isHydrated, clear } = usePendingMilestoneNotificationStore();
  const router = useRouter();
  const segments = useSegments();
  const onboarding = segments.some((segment) => segment === "(onboarding)");
  useEffect(() => {
    if (!pending || !isHydrated || !auth.isHydrated || !auth.isAuthenticated || !auth.user) return;
    if (pending.uid !== auth.user.uid) { clear(pending.receivedAt); return; }
    if (!profile.isUserHydrated || profile.user?.uid !== pending.uid || onboarding || activeWorkoutDraft) return;
    // withAnchor keeps Profile underneath, so Back and the Profile tab can reach it.
    router.push("/(protected)/(tabs)/(profile)/milestoneHistory", { withAnchor: true });
    clear(pending.receivedAt);
  }, [pending, isHydrated, auth.isHydrated, auth.isAuthenticated, auth.user, profile.isUserHydrated,
    profile.user, onboarding, activeWorkoutDraft, router, clear]);
  return null;
}
