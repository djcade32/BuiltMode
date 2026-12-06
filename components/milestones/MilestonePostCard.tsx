import { Pressable, StyleSheet, View } from "react-native";
import { FontAwesome6 } from "@expo/vector-icons";
import { ThemedText } from "@/components/themed-text";
import Avatar from "@/components/ui/Avatar";
import { Colors, Typography } from "@/constants/theme";

type Props = {
  uid: string;
  displayName: string;
  username: string;
  avatarUrl: string | null;
  timeLabel: string;
  threshold: number;
  milestoneType?: "week_streak_milestone" | "activity_days_milestone" | "mode_score_milestone";
  respectCount?: number;
  isRespected?: boolean;
  respectDisabled?: boolean;
  respectLabel?: string;
  onProfilePress?: () => void;
  onRespectPress?: () => void;
  onRespectCountPress?: () => void;
};

/** Shared presentation for the published post and its non-interactive preview. */
export default function MilestonePostCard({
  uid, displayName, username, avatarUrl, timeLabel, threshold, milestoneType = "week_streak_milestone",
  respectCount = 0, isRespected = false, respectDisabled = false,
  respectLabel = "Give respect", onProfilePress, onRespectPress, onRespectCountPress,
}: Props) {
  return (
    <View style={styles.card}>
      <View style={styles.content}>
        <Pressable
          onPress={onProfilePress}
          disabled={!onProfilePress}
          accessibilityRole={onProfilePress ? "button" : undefined}
          accessibilityLabel={onProfilePress ? `View ${displayName}'s profile` : undefined}
          style={styles.header}
        >
          <Avatar uid={uid} avatarUrl={avatarUrl} displayName={displayName} username={username} size={44} />
          <View style={styles.identity}>
            <ThemedText style={styles.name} numberOfLines={1}>{displayName}</ThemedText>
            <ThemedText style={styles.muted} numberOfLines={1}>@{username} · {timeLabel}</ThemedText>
          </View>
        </Pressable>
        <View style={styles.titleRow}>
          <ThemedText style={styles.title} numberOfLines={1} ellipsizeMode="tail">
            {milestoneType === "mode_score_milestone" ? `Mode Score ${threshold} reached` : milestoneType === "activity_days_milestone" ? `${threshold} active days` : `${threshold}-week streak`}
          </ThemedText>
          <View style={styles.badge}>
            <ThemedText style={styles.badgeText}>MILESTONE</ThemedText>
          </View>
        </View>
        <ThemedText style={styles.muted}>{milestoneType === "mode_score_milestone" ? "A lifetime achievement in consistency." : milestoneType === "activity_days_milestone" ? `${threshold} days of showing up.` : `${threshold} qualifying weeks of keeping a commitment.`}</ThemedText>
        <ThemedText style={styles.motto}>Discipline is built, not given.</ThemedText>
      </View>
      <View style={styles.footer}>
        <Pressable
          accessibilityRole={onRespectPress ? "button" : undefined}
          accessibilityLabel={onRespectPress ? respectLabel : undefined}
          disabled={!onRespectPress || respectDisabled}
          hitSlop={10}
          onPress={onRespectPress}
        >
          <FontAwesome6 name="hand-fist" size={22} color={isRespected ? Colors.accent.primary : Colors.icon} />
        </Pressable>
        <Pressable
          accessibilityRole={onRespectCountPress ? "button" : undefined}
          accessibilityLabel={onRespectCountPress ? `View ${respectCount} respects` : undefined}
          disabled={!onRespectCountPress}
          hitSlop={10}
          onPress={onRespectCountPress}
        >
          <ThemedText style={styles.muted}>{respectCount}</ThemedText>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: Colors.background.secondary,
    borderRadius: 16,
    borderWidth: 1,
    borderTopWidth: 3,
    borderColor: Colors.cardBorder,
    borderTopColor: Colors.accent.primary,
    overflow: "hidden",
  },
  content: { padding: 20, gap: 12 },
  header: { flexDirection: "row", alignItems: "center", gap: 12 },
  identity: { flex: 1, minWidth: 0 },
  name: { fontSize: 15, fontFamily: Typography.family.primary.bold },
  muted: { color: Colors.icon, fontSize: 12, lineHeight: 18 },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 12 },
  title: { flex: 1, minWidth: 0, fontSize: 20, fontFamily: Typography.family.primary.bold },
  badge: {
    flexShrink: 0,
    borderWidth: 1,
    borderColor: Colors.accent.primary,
    backgroundColor: "#C6A34A1F",
    borderRadius: 999,
    paddingVertical: 3,
    paddingHorizontal: 8,
  },
  badgeText: { color: Colors.accent.primary, fontSize: 9, fontFamily: Typography.family.primary.bold },
  motto: { color: Colors.accent.primary, fontSize: 12, marginVertical: 8 },
  footer: {
    borderTopWidth: 1,
    borderTopColor: Colors.cardBorder,
    padding: 16,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
});
