import { Pressable, StyleSheet, View } from "react-native";
import { FontAwesome6 } from "@expo/vector-icons";
import type { CrewMilestoneType } from "@builtmode/shared";
import { getCrewInitials } from "@/components/crews/CrewListRow";
import { Milestone } from "@/packages/shared/src/schemas/milestone";
import { ThemedText } from "@/components/themed-text";
import Avatar from "@/components/ui/Avatar";
import { Colors, Typography } from "@/constants/theme";
import { getMilestoneDetails } from "./milestoneDetails";

type Props = {
  /** The crew earned it, so its name and initials take the place of a person's profile. */
  isCrew?: boolean;
  uid: string;
  displayName: string;
  username?: string;
  avatarUrl: string | null;
  timeLabel: string;
  threshold: number;
  milestoneType?: Milestone["type"] | CrewMilestoneType;
  /** For a post that isn't a milestone, the copy to show in place of `milestoneType`'s. */
  details?: ReturnType<typeof getMilestoneDetails>;
  eyebrow?: string;
  respectCount?: number;
  isRespected?: boolean;
  respectDisabled?: boolean;
  respectLabel?: string;
  onProfilePress?: () => void;
  onRespectPress?: () => void;
};

/** Shared presentation for the published post and its non-interactive preview. */
export default function MilestonePostCard({
  isCrew = false, uid, displayName, username, avatarUrl, timeLabel, threshold, milestoneType = "week_streak_milestone",
  respectCount = 0, isRespected = false, respectDisabled = false,
  respectLabel = "Give respect", onProfilePress, onRespectPress,
  details = getMilestoneDetails(milestoneType, threshold), eyebrow = isCrew ? "CREW MILESTONE" : "MILESTONE",
}: Props) {
  return (
    <View style={styles.card}>
      <View style={styles.content}>
        <Pressable
          onPress={onProfilePress}
          disabled={!onProfilePress}
          accessibilityRole={onProfilePress ? "button" : undefined}
          accessibilityLabel={onProfilePress ? (isCrew ? `View ${displayName}` : `View ${displayName}'s profile`) : undefined}
          style={styles.header}
        >
          {isCrew ? (
            <View style={styles.crewInitials}>
              <ThemedText style={styles.crewInitialsText}>{getCrewInitials(displayName)}</ThemedText>
            </View>
          ) : (
            <Avatar uid={uid} avatarUrl={avatarUrl} displayName={displayName} username={username} size={44} />
          )}
          <View style={styles.identity}>
            <ThemedText style={styles.name} numberOfLines={1}>{displayName}</ThemedText>
            <ThemedText style={styles.muted} numberOfLines={1}>{isCrew ? "Private crew" : `@${username}`} · {timeLabel}</ThemedText>
          </View>
        </Pressable>
        <View style={styles.plaque} accessible accessibilityLabel={`${details.title}. ${details.description}`}>
          <View style={styles.eyebrowRow}>
            <View style={styles.eyebrowLine} />
            <ThemedText style={styles.eyebrow}>{eyebrow}</ThemedText>
            <View style={styles.eyebrowLine} />
          </View>
          <View style={styles.medallion}>
            <FontAwesome6 name={details.icon} size={22} color={Colors.accent.primary} />
          </View>
          <ThemedText style={styles.number}>{threshold}</ThemedText>
          <ThemedText style={styles.unit}>{details.unit}</ThemedText>
          <ThemedText style={styles.description}>{details.description}</ThemedText>
        </View>
        <ThemedText style={styles.motto}>Discipline is built, not given.</ThemedText>
      </View>
      <View style={styles.footer}>
        <Pressable
          accessibilityRole={onRespectPress ? "button" : undefined}
          accessibilityLabel={onRespectPress ? respectLabel : undefined}
          disabled={!onRespectPress || respectDisabled}
          hitSlop={10}
          onPress={onRespectPress}
          style={styles.respect}
        >
          <FontAwesome6 name="hand-fist" size={22} color={isRespected ? Colors.accent.primary : Colors.icon} />
          {respectCount > 0 && <ThemedText style={styles.muted}>{respectCount}</ThemedText>}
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
    borderColor: "#C6A34A59",
    overflow: "hidden",
  },
  content: { padding: 20, gap: 12 },
  header: { flexDirection: "row", alignItems: "center", gap: 12 },
  crewInitials: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: "rgba(211, 174, 75, 0.14)",
    justifyContent: "center",
    alignItems: "center",
  },
  crewInitialsText: { color: Colors.accent.primary, fontSize: 15, fontFamily: Typography.family.primary.bold },
  identity: { flex: 1, minWidth: 0 },
  name: { fontSize: 15, fontFamily: Typography.family.primary.bold },
  muted: { color: Colors.icon, fontSize: 12, lineHeight: 18 },
  plaque: {
    marginTop: 4,
    alignItems: "center",
    paddingVertical: 20,
    paddingHorizontal: 16,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#C6A34A33",
    backgroundColor: "#C6A34A0F",
  },
  eyebrowRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  eyebrowLine: { width: 22, height: 1, backgroundColor: "#C6A34A66" },
  eyebrow: {
    color: Colors.accent.primary,
    fontSize: 10,
    letterSpacing: 2,
    fontFamily: Typography.family.secondary.semibold,
  },
  medallion: {
    width: 56,
    height: 56,
    marginTop: 16,
    borderRadius: 28,
    borderWidth: 1.5,
    borderColor: Colors.accent.primary,
    backgroundColor: "#C6A34A1A",
    alignItems: "center",
    justifyContent: "center",
  },
  number: {
    marginTop: 12,
    fontSize: 44,
    lineHeight: 52,
    fontFamily: Typography.family.tertiary.regular,
  },
  unit: {
    color: Colors.gray,
    fontSize: 11,
    letterSpacing: 2.5,
    fontFamily: Typography.family.secondary.semibold,
  },
  description: { marginTop: 12, color: Colors.text.secondary, fontSize: 12, lineHeight: 18, textAlign: "center" },
  motto: { color: Colors.accent.primary, fontSize: 12, fontStyle: "italic", textAlign: "center", marginBottom: 4 },
  footer: {
    borderTopWidth: 1,
    borderTopColor: Colors.cardBorder,
    padding: 16,
    flexDirection: "row",
  },
  respect: { flexDirection: "row", alignItems: "center", gap: 12 },
});
