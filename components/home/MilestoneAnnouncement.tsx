import { Feather } from "@expo/vector-icons";
import ShareMilestoneSheet from "@/components/milestones/ShareMilestoneSheet";
import { ThemedText } from "@/components/themed-text";
import { Colors, Typography } from "@/constants/theme";
import { useMilestones } from "@/hooks/user/useMilestones";
import { Milestone } from "@/packages/shared/src/schemas/milestone";
import { useUserStore } from "@/stores/user-store";
import { useState } from "react";
import { Alert, Pressable, StyleSheet, View } from "react-native";

export default function MilestoneAnnouncement() {
  const { user } = useUserStore();
  return user ? (
    <Announcement key={user.uid} uid={user.uid} displayName={user.displayName} username={user.username} avatarUrl={user.avatarUrl ?? null} />
  ) : null;
}
function Announcement({ uid, displayName, username, avatarUrl }: {
  uid: string; displayName: string; username: string; avatarUrl: string | null;
}) {
  const { milestone, isPending, act } = useMilestones(uid);
  const [preview, setPreview] = useState<Milestone | null>(null);
  const [shared, setShared] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const activeMilestone = preview ?? milestone;
  if (!activeMilestone) return null;
  const run = async (action: "share" | "dismiss") => {
    try {
      setError(null);
      if (await act(activeMilestone.id, action)) {
        if (action === "share") setShared(true);
        else setPreview(null);
      }
    } catch {
      if (useUserStore.getState().user?.uid !== uid) return;
      if (action === "share") setError("Unable to share. Please try again.");
      else Alert.alert("Unable to dismiss", "Please try again.");
    }
  };
  return (
    <>
      {milestone && (
        <View style={styles.banner}>
          <View style={styles.header}>
            <View style={styles.labelRow}>
              <Feather name="flag" size={16} color={Colors.accent.primary} />
              <ThemedText style={styles.label}>MILESTONE REACHED</ThemedText>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Dismiss milestone"
              hitSlop={12}
              disabled={isPending}
              onPress={() => void run("dismiss")}
            >
              <Feather name="x" size={18} color={Colors.icon} />
            </Pressable>
          </View>
          <ThemedText style={styles.title}>{milestone.type === "mode_score_milestone" ? `Mode Score ${milestone.threshold} reached` : milestone.type === "activity_days_milestone" ? `${milestone.threshold} days of showing up.` : `${milestone.threshold} weeks of discipline.`}</ThemedText>
          <ThemedText style={styles.description}>
            {milestone.type === "mode_score_milestone"
              ? "You reached a new level of consistency. This lifetime achievement is yours to keep."
              : milestone.type === "activity_days_milestone"
              ? `You completed workouts on ${milestone.threshold} different days. Every day of effort counts.`
              : `You met your training target across ${milestone.threshold} qualifying weeks. Deload weeks preserve your streak.`}
          </ThemedText>
          {milestone.sharedAt ? (
            <View style={styles.shareRow}>
              <Feather name="check-circle" size={16} color={Colors.accent.primary} />
              <ThemedText style={styles.share}>SHARED WITH FRIENDS</ThemedText>
            </View>
          ) : <Pressable
            accessibilityRole="button"
            disabled={isPending}
            style={styles.shareRow}
            onPress={() => {
              setError(null);
              setShared(false);
              setPreview(milestone);
            }}
          >
            <Feather name="upload" size={16} color={Colors.accent.primary} />
            <ThemedText style={styles.share}>SHARE MILESTONE</ThemedText>
          </Pressable>}
        </View>
      )}
      {preview && (
        <ShareMilestoneSheet
          uid={uid}
          avatarUrl={avatarUrl}
          milestone={preview}
          displayName={displayName}
          username={username}
          isPending={isPending}
          shared={shared}
          error={error}
          onClose={() => setPreview(null)}
          onShare={() => void run("share")}
        />
      )}
    </>
  );
}
const styles = StyleSheet.create({
  banner: {
    backgroundColor: "#C6A34A08",
    borderColor: "#C6A34A70",
    borderWidth: 1,
    borderRadius: 12,
    padding: 20,
    gap: 16,
  },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  label: { color: Colors.accent.primary, fontSize: 11, letterSpacing: 2 },
  labelRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  shareRow: {
    flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8,
    borderTopWidth: 1, borderTopColor: "#C6A34A33", paddingTop: 16, marginTop: 4,
  },
  title: { fontFamily: Typography.family.primary.bold, fontSize: 20 },
  description: { fontSize: 13, lineHeight: 20, color: Colors.icon },
  share: {
    fontFamily: Typography.family.primary.bold,
    fontSize: 12,
    color: Colors.accent.primary,
    paddingVertical: 8,
  },
});
