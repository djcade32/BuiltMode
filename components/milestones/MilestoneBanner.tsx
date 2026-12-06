import { Feather } from "@expo/vector-icons";
import { Pressable, StyleSheet, View } from "react-native";
import { ThemedText } from "@/components/themed-text";
import { Colors, Typography } from "@/constants/theme";
import { Milestone } from "@/packages/shared/src/schemas/milestone";

type Props = { milestone: Milestone; isPending: boolean; onShare: () => void; onDismiss: () => void };
export default function MilestoneBanner({ milestone, isPending, onShare, onDismiss }: Props) {
  return (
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
          onPress={onDismiss}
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
        onPress={onShare}
      >
        <Feather name="upload" size={16} color={Colors.accent.primary} />
        <ThemedText style={styles.share}>SHARE MILESTONE</ThemedText>
      </Pressable>}
    </View>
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
