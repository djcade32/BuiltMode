import { invitationDestination } from "@/lib/utils/appLinks";
import { useAuthStore } from "@/stores/auth-store";
import { usePendingAppLinkStore } from "@/stores/pending-app-link-store";
import { useUserStore } from "@/stores/user-store";
import { useWorkoutStore } from "@/stores/workout-store";
import { useRouter, useSegments } from "expo-router";
import { useEffect, useRef } from "react";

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

  useEffect(() => {
    if (!isHydrated || !pending || !auth.isHydrated || !auth.isAuthenticated || !auth.user) return;
    if (!pending.ownerUid) {
      claim(auth.user.uid);
      return;
    }
    if ((pending.ownerUid && pending.ownerUid !== auth.user.uid) ||
      pending.destination.type !== "friend-invitation" || !invitationDestination(pending.destination.uid)) {
      clear(pending.receivedAt);
      return;
    }
    if (!profile.isUserHydrated || profile.user?.uid !== auth.user.uid || onboarding || activeWorkoutDraft) return;
    if (opened.current === pending.receivedAt) return;
    opened.current = pending.receivedAt;
    router.replace({ pathname: "/(protected)/(tabs)/(feed)/findFriends", params: { inviteUid: pending.destination.uid } });
  }, [isHydrated, pending, auth.isHydrated, auth.isAuthenticated, auth.user, profile.isUserHydrated, profile.user, onboarding, activeWorkoutDraft, clear, claim, router]);
  return null;
}
