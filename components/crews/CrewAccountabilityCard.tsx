import { ThemedText } from "@/components/themed-text";
import { Colors, Typography } from "@/constants/theme";
import { getFirstName } from "@/lib/crews/inviteEligibility";
import type { CrewDetails } from "@builtmode/shared";
import { StyleSheet, View } from "react-native";

type Props = { details: CrewDetails; viewerUid: string };

/** Explains who isn't counted toward "met target" this week, or returns null if everyone is. */
export function getNotCountedNote(members: CrewDetails["members"], viewerUid: string): string | null {
  const notCounted = members.filter((member) => member.isDeloadWeek || member.isPracticeWeek);
  if (notCounted.length === 0) return null;
  if (notCounted.length > 1) return `${notCounted.length} members are on a deload or practice week and aren't counted.`;
  const [member] = notCounted;
  const reason = member.isDeloadWeek ? "on a deload week" : "in a practice week";
  if (member.uid === viewerUid) return `You're ${reason} and aren't counted.`;
  return `${getFirstName(member.displayName)} is ${reason} and isn't counted.`;
}

const formatWeeks = (weeks: number) => `${weeks} ${weeks === 1 ? "week" : "weeks"}`;

/** The crew's week at a glance: how many members met their target, plus the crew streak. */
export default function CrewAccountabilityCard({ details, viewerUid }: Props) {
  const { summary, members } = details;
  const note = getNotCountedNote(members, viewerUid);
  // With nobody counted, "0 / 0" would read like a failed week, so show a dash instead.
  const hasCountedMembers = summary.membersCounted > 0;

  return (
    <View style={styles.card}>
      <View style={styles.headerRow}>
        <ThemedText style={styles.label}>CREW ACCOUNTABILITY</ThemedText>
        <ThemedText style={styles.label}>THIS WEEK</ThemedText>
      </View>

      <View
        accessible
        accessibilityLabel={hasCountedMembers
          ? `${summary.membersMetTarget} of ${summary.membersCounted} members met their target`
          : "No members are counted this week"}
      >
        <View style={styles.bigRow}>
          {hasCountedMembers ? (
            <>
              <ThemedText style={styles.bigNumber}>{summary.membersMetTarget}</ThemedText>
              <ThemedText style={styles.bigTotal}>/ {summary.membersCounted}</ThemedText>
            </>
          ) : (
            <ThemedText style={[styles.bigNumber, styles.emptyNumber]}>–</ThemedText>
          )}
        </View>
        <ThemedText style={styles.caption}>Members met target</ThemedText>
      </View>
      {note && <ThemedText style={styles.note}>{note}</ThemedText>}

      <View style={styles.stats}>
        <View style={styles.stat} accessible accessibilityLabel={`Crew streak, ${formatWeeks(summary.streakWeeks)}`}>
          <ThemedText style={styles.label}>CREW STREAK</ThemedText>
          <View style={styles.streakRow}>
            <ThemedText style={[styles.statNumber, styles.currentStreak]}>{summary.streakWeeks}</ThemedText>
            <ThemedText style={styles.weeks}>{summary.streakWeeks === 1 ? "week" : "weeks"}</ThemedText>
          </View>
        </View>
        <View style={styles.divider} />
        <View style={styles.stat} accessible accessibilityLabel={`Best streak, ${formatWeeks(summary.bestStreakWeeks)}`}>
          <ThemedText style={styles.label}>BEST STREAK</ThemedText>
          <View style={styles.streakRow}>
            <ThemedText style={styles.statNumber}>{summary.bestStreakWeeks}</ThemedText>
            <ThemedText style={styles.weeks}>{summary.bestStreakWeeks === 1 ? "week" : "weeks"}</ThemedText>
          </View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: 12,
    padding: 20,
    backgroundColor: Colors.background.secondary,
    borderColor: Colors.cardBorder,
    borderWidth: 1,
    borderRadius: 12,
  },
  headerRow: { flexDirection: "row", justifyContent: "space-between" },
  label: { fontSize: 11, letterSpacing: 0.5, color: Colors.icon, fontFamily: Typography.family.primary.bold },
  bigRow: { flexDirection: "row", alignItems: "baseline", gap: 6 },
  bigNumber: { fontSize: 40, lineHeight: 48, color: Colors.accent.primary, fontFamily: Typography.family.secondary.bold },
  emptyNumber: { color: Colors.icon },
  bigTotal: { fontSize: 20, color: Colors.text.secondary, fontFamily: Typography.family.secondary.medium },
  caption: { fontSize: 12, color: Colors.text.secondary },
  note: { fontSize: 12, color: Colors.icon, fontStyle: "italic" },
  stats: {
    flexDirection: "row",
    alignItems: "center",
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: Colors.cardBorder,
  },
  stat: { flex: 1, gap: 4 },
  streakRow: { flexDirection: "row", alignItems: "baseline", gap: 6 },
  statNumber: { fontSize: 26, fontFamily: Typography.family.secondary.bold },
  currentStreak: { color: Colors.accent.primary },
  weeks: { fontSize: 15, color: Colors.text.secondary },
  divider: { width: 1, alignSelf: "stretch", backgroundColor: Colors.cardBorder, marginHorizontal: 16 },
});
