import WeeklyProgressBar from "@/components/feed/feedItems/WeeklyProgressBar";
import { ThemedText } from "@/components/themed-text";
import Avatar from "@/components/ui/Avatar";
import DropdownMenu from "@/components/ui/DropdownMenu";
import { Border, Colors, Typography } from "@/constants/theme";
import type { CrewMemberDetails } from "@builtmode/shared";
import { FontAwesome6, MaterialIcons } from "@expo/vector-icons";
import { ActivityIndicator, StyleSheet, TouchableOpacity, View } from "react-native";

type Props = {
  member: CrewMemberDetails;
  onPress: () => void;
  /** Given only to the owner, for other members' rows. */
  onRemove?: () => void;
  onNudge: () => void;
  isNudging?: boolean;
};

/** The line under the bar: how close the member is, or why they aren't counted this week. */
export function getMemberWeekNote(member: CrewMemberDetails): string {
  if (member.isPracticeWeek) return "Practice week · not counted";
  if (member.isDeloadWeek) return "Deload week · not counted";
  if (member.metTarget) return "Target met";
  const remaining = Math.max(0, member.weeklyTargetDays - member.activeDays);
  return `${remaining} training ${remaining === 1 ? "day" : "days"} remaining`;
}

export default function CrewMemberRow({ member, onPress, onRemove, onNudge, isNudging = false }: Props) {
  const isNotCounted = member.isDeloadWeek || member.isPracticeWeek;
  const days = `${member.activeDays} of ${member.weeklyTargetDays} training days`;
  const note = getMemberWeekNote(member);

  return (
    <View style={styles.container}>
      <View style={styles.top}>
        <TouchableOpacity
          activeOpacity={0.8}
          style={styles.main}
          onPress={onPress}
          accessibilityRole="button"
          accessibilityLabel={`${member.displayName}${member.role === "owner" ? ", owner" : ""}, ${days}, ${note}`}
        >
          <Avatar uid={member.uid} avatarUrl={member.avatarUrl} displayName={member.displayName} size={44} />
          <View style={styles.info}>
            <View style={styles.nameRow}>
              <ThemedText style={styles.name} numberOfLines={1}>{member.displayName}</ThemedText>
              {member.role === "owner" && <ThemedText style={[styles.tag, styles.ownerTag]}>OWNER</ThemedText>}
              {member.isDeloadWeek && <ThemedText style={[styles.tag, styles.deloadTag]}>DELOAD</ThemedText>}
            </View>
            <ThemedText style={styles.days} numberOfLines={1}>{days}</ThemedText>
          </View>
        </TouchableOpacity>

        {member.metTarget && !isNotCounted && (
          <FontAwesome6 name="circle-check" size={20} color={Colors.accent.primary} accessibilityLabel="Met target" />
        )}

        {onRemove && (
          <DropdownMenu
            renderTriggerItem={
              <View accessible accessibilityRole="button" accessibilityLabel={`Options for ${member.displayName}`} style={styles.menuTrigger}>
                <MaterialIcons name="more-vert" size={22} color={Colors.icon} />
              </View>
            }
            options={[{
              text: "Remove from crew",
              onSelect: onRemove,
              icon: <FontAwesome6 name="user-minus" size={16} color={Colors.error} />,
              menuOptionCustomStyles: { optionText: { color: Colors.error } },
            }]}
            menuOptionsCustomStyles={{ optionsContainer: { width: 190 } }}
          />
        )}
      </View>

      <View style={isNotCounted && styles.faded}>
        <WeeklyProgressBar
          weeklyProgress={member.activeDays}
          weeklyTarget={member.weeklyTargetDays}
          isPractice={member.isPracticeWeek}
        />
      </View>
      {/* The nudge sits beside the days left, so the top line keeps room for the name. */}
      <View style={styles.bottom}>
        <ThemedText style={[styles.note, member.metTarget && !isNotCounted && styles.noteMet]}>{note}</ThemedText>
        {member.canNudge && (
          <TouchableOpacity
            style={styles.nudge}
            onPress={onNudge}
            disabled={isNudging}
            accessibilityRole="button"
            accessibilityLabel={`Nudge ${member.displayName}`}
          >
            {isNudging ? <ActivityIndicator size="small" color={Colors.accent.primary} /> : (
              <>
                <FontAwesome6 name="bell" size={12} color={Colors.accent.primary} />
                <ThemedText style={styles.nudgeText}>NUDGE</ThemedText>
              </>
            )}
          </TouchableOpacity>
        )}
        {member.nudgedByMe && (
          <View style={[styles.nudge, styles.nudged]} accessible accessibilityLabel={`You nudged ${member.displayName} this week`}>
            <FontAwesome6 name="check" size={11} color={Colors.icon} />
            <ThemedText style={[styles.nudgeText, styles.nudgedText]}>NUDGED</ThemedText>
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 16,
    borderBottomColor: Colors.cardBorder,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  top: { flexDirection: "row", alignItems: "center", gap: 10 },
  main: { flex: 1, flexDirection: "row", alignItems: "center", gap: 12 },
  info: { flex: 1, gap: 4 },
  nameRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  name: { flexShrink: 1, fontSize: 15, fontFamily: Typography.family.primary.semibold },
  days: { fontSize: 13, color: Colors.text.secondary },
  tag: {
    fontSize: 9,
    letterSpacing: 0.6,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: Border.radius.sm,
    overflow: "hidden",
    fontFamily: Typography.family.primary.bold,
  },
  ownerTag: { color: Colors.accent.primary, backgroundColor: "#c6a34a26" },
  deloadTag: { color: Colors.accent.secondary, backgroundColor: "#4a6c8c33" },
  nudge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    minWidth: 76,
    justifyContent: "center",
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: Border.radius.md,
    borderWidth: 1,
    borderColor: "#c6a34a66",
    backgroundColor: "#c6a34a1f",
  },
  nudgeText: { fontSize: 11, letterSpacing: 0.6, color: Colors.accent.primary, fontFamily: Typography.family.primary.bold },
  nudged: { borderColor: Colors.cardBorder, backgroundColor: "transparent" },
  nudgedText: { color: Colors.icon },
  faded: { opacity: 0.5 },
  bottom: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, minHeight: 28 },
  note: { flexShrink: 1, fontSize: 12, color: Colors.icon },
  noteMet: { color: Colors.accent.primary },
  menuTrigger: { paddingVertical: 8 },
});
