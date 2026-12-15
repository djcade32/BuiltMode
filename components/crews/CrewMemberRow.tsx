import { ThemedText } from "@/components/themed-text";
import Avatar from "@/components/ui/Avatar";
import DropdownMenu from "@/components/ui/DropdownMenu";
import Progressbar from "@/components/ui/Progressbar";
import { Border, Colors, Typography } from "@/constants/theme";
import type { CrewMemberDetails } from "@builtmode/shared";
import { FontAwesome6, MaterialIcons } from "@expo/vector-icons";
import { StyleSheet, TouchableOpacity, View } from "react-native";

type Props = {
  member: CrewMemberDetails;
  onPress: () => void;
  /** Given only to the owner, for other members' rows. */
  onRemove?: () => void;
};

/** "4 of 5 days", with a note when the member isn't counted toward the crew's target this week. */
export function formatMemberProgress(member: CrewMemberDetails): string {
  const days = `${member.activeDays} of ${member.weeklyTargetDays} days`;
  if (member.isDeloadWeek || member.isPracticeWeek) return `${days} · not counted this week`;
  return days;
}

export default function CrewMemberRow({ member, onPress, onRemove }: Props) {
  const isNotCounted = member.isDeloadWeek || member.isPracticeWeek;
  const percentage = member.weeklyTargetDays > 0
    ? Math.min(100, Math.round((member.activeDays / member.weeklyTargetDays) * 100))
    : 0;
  const progressText = formatMemberProgress(member);

  return (
    <View style={styles.container}>
      <TouchableOpacity
        activeOpacity={0.8}
        style={styles.main}
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={`${member.displayName}${member.role === "owner" ? ", owner" : ""}, ${progressText}${member.metTarget ? ", met target" : ""}`}
      >
        <Avatar uid={member.uid} avatarUrl={member.avatarUrl} displayName={member.displayName} size={40} />
        <View style={styles.info}>
          <View style={styles.nameRow}>
            <ThemedText style={styles.name} numberOfLines={1}>{member.displayName}</ThemedText>
            {member.role === "owner" && <ThemedText style={[styles.tag, styles.ownerTag]}>OWNER</ThemedText>}
            {member.isDeloadWeek && <ThemedText style={[styles.tag, styles.deloadTag]}>DELOAD</ThemedText>}
          </View>
          <View style={[styles.progressRow, isNotCounted && styles.faded]}>
            <View style={styles.progress}>
              <Progressbar percentage={percentage} height={6} />
            </View>
            {member.metTarget && <FontAwesome6 name="circle-check" size={14} color={Colors.accent.primary} />}
          </View>
          <ThemedText style={styles.progressText} numberOfLines={1}>{progressText}</ThemedText>
        </View>
      </TouchableOpacity>
      {onRemove && (
        <DropdownMenu
          renderTriggerItem={
            <View accessible accessibilityRole="button" accessibilityLabel={`Options for ${member.displayName}`} style={styles.menuTrigger}>
              <MaterialIcons name="more-horiz" size={22} color={Colors.icon} />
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
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomColor: Colors.cardBorder,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  main: { flex: 1, flexDirection: "row", alignItems: "center", gap: 12 },
  info: { flex: 1, gap: 6 },
  nameRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  name: { flexShrink: 1, fontSize: 14, fontFamily: Typography.family.primary.semibold },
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
  progressRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  faded: { opacity: 0.5 },
  progress: { flex: 1 },
  progressText: { fontSize: 11, color: Colors.icon },
  menuTrigger: { paddingLeft: 12, paddingVertical: 8 },
});
