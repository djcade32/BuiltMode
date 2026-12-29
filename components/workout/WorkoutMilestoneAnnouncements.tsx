import { useEffect, useRef, useState } from "react";
import { Alert, AppState, Pressable, View } from "react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import MilestoneBanner from "@/components/milestones/MilestoneBanner";
import { ThemedText } from "@/components/themed-text";
import { Colors } from "@/constants/theme";
import { useMilestoneHistorySharing } from "@/hooks/user/useMilestoneHistorySharing";
import { Milestone } from "@/packages/shared/src/schemas/milestone";
import { getWorkoutMilestones, updateMilestone } from "@/services/milestone-service";
import { useUserStore } from "@/stores/user-store";

type Props = { uid: string; sessionId: string };
export default function WorkoutMilestoneAnnouncements({ uid, sessionId }: Props) {
  const { user } = useUserStore();
  return user?.uid === uid && sessionId ? <Announcements key={`${uid}:${sessionId}`} uid={uid} sessionId={sessionId} /> : null;
}
function Announcements({ uid, sessionId }: Props) {
  const client = useQueryClient();
  const queryKey = ["milestones", uid, "workout", sessionId];
  const query = useQuery({ queryKey, queryFn: () => getWorkoutMilestones(uid, sessionId) });
  const sharing = useMilestoneHistorySharing(uid);
  const busy = useRef(false);
  const mounted = useRef(true);
  const [dismissing, setDismissing] = useState(false);
  const [now, setNow] = useState(Date.now);
  const { refetch } = query;
  useEffect(() => {
    mounted.current = true;
    const listener = AppState.addEventListener("change", (state) => {
      if (state === "active") { setNow(Date.now()); void refetch(); }
    });
    return () => { mounted.current = false; listener.remove(); };
  }, [refetch]);
  const current = () => mounted.current && useUserStore.getState().user?.uid === uid;
  const dismiss = async (id: string) => {
    if (!current() || busy.current || sharing.pending) return;
    busy.current = true;
    setDismissing(true);
    try {
      await updateMilestone(id, "dismiss");
      if (!current()) return;
      await client.cancelQueries({ queryKey, exact: true });
      client.setQueryData<Milestone[]>(queryKey, (items) => items?.map((item) =>
        item.id === id ? { ...item, dismissedAt: Date.now() } : item));
      void client.invalidateQueries({ queryKey: ["milestones", uid] });
      void client.invalidateQueries({ queryKey: ["milestone-history", uid] });
    } catch {
      if (current()) Alert.alert("Unable to dismiss", "Please try again.");
    } finally {
      busy.current = false;
      if (current()) setDismissing(false);
    }
  };
  // Session and category checks also protect restored screens and stale query data.
  const visible = (query.data ?? []).filter((item) => item.workoutSessionId === sessionId &&
    item.earnedVia === "workout" && item.type !== "week_streak_milestone" &&
    !item.dismissedAt && item.expiresAt > now && (!item.sharedAt || item.sharedVia === "automatic"));
  // Most workouts earn no milestone, so leave no gap on the screen when there is nothing to show.
  const hasContent = query.isError || visible.length > 0;
  return <View style={hasContent && { gap: 12, paddingTop: 32, paddingHorizontal: 24 }}>
    {query.isError && <Pressable accessibilityRole="button" onPress={() => void refetch()}>
      <ThemedText style={{ color: Colors.icon, fontSize: 12 }}>Unable to load milestones. Tap to retry.</ThemedText>
    </Pressable>}
    {visible.map((milestone) => <MilestoneBanner key={milestone.id} milestone={milestone}
      isPending={dismissing || sharing.pending} onDismiss={() => void dismiss(milestone.id)}
      onShare={() => { if (!busy.current) sharing.open(milestone); }} />)}
    {sharing.sheet}
  </View>;
}
