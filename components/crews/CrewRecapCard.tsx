import { ThemedText } from "@/components/themed-text";
import { Colors, Typography } from "@/constants/theme";
import dayjs from "@/lib/dayjs";
import type { CrewRecapMember, CrewWeeklyRecap } from "@builtmode/shared";
import { Feather } from "@expo/vector-icons";
import { StyleSheet, View } from "react-native";

type Props = { recap: CrewWeeklyRecap };

/** "Dec 14 – Dec 20" for the week that started on Monday `weekId`. */
export function formatRecapWeek(weekId: string): string {
  const monday = dayjs(weekId);
  return `${monday.format("MMM D")} – ${monday.add(6, "day").format("MMM D")}`;
}

/** One member's week in a few words. Deload and practice weeks are never shown as a miss. */
export function getRecapMemberStatus(member: CrewRecapMember): string {
  if (member.isPracticeWeek) return "Getting started";
  if (member.isDeloadWeek) return "Recovery week";
  const days = `${member.activeDays} of ${member.weeklyTargetDays} days`;
  return member.metTarget ? `Met target · ${days}` : days;
}

/** Compares with the week before, e.g. "Up from 3 the week before", or null with nothing to compare. */
export function getRecapTrend(recap: CrewWeeklyRecap): string | null {
  const previous = recap.previousSummary;
  if (!previous || previous.membersCounted === 0) return null;
  const change = recap.summary.membersMetTarget - previous.membersMetTarget;
  if (change === 0) return "Same as the week before";
  return `${change > 0 ? "Up" : "Down"} from ${previous.membersMetTarget} the week before`;
}

/** "Crew workout: 2 of 3 finished Leg Day", or null when no workout was picked that week. */
export function getRecapCrewWorkout({ crewWorkout, members }: CrewWeeklyRecap): string | null {
  if (!crewWorkout) return null;
  const { name, finishedCount } = crewWorkout;
  const everyoneFinished = members.length > 1 && finishedCount === members.length;
  const count = everyoneFinished ? `all ${finishedCount}` : `${finishedCount} of ${members.length}`;
  return `Crew workout: ${count} finished ${name}`;
}

/** Last week's results for the whole crew, shown once every member's week has ended. */
export default function CrewRecapCard({ recap }: Props) {
  const { summary, members } = recap;
  const hasCountedMembers = summary.membersCounted > 0;
  const trend = getRecapTrend(recap);
  const crewWorkout = getRecapCrewWorkout(recap);

  return (
    <View style={styles.card}>
      <View style={styles.headerRow}>
        <ThemedText style={styles.label}>LAST WEEK</ThemedText>
        <ThemedText style={styles.label}>{formatRecapWeek(recap.weekId).toUpperCase()}</ThemedText>
      </View>

      <View
        accessible
        accessibilityLabel={hasCountedMembers
          ? `Last week, ${summary.membersMetTarget} of ${summary.membersCounted} members met their target`
          : "No members were counted last week"}
      >
        <View style={styles.bigRow}>
          {hasCountedMembers ? (
            <>
              <ThemedText style={styles.bigNumber}>{summary.membersMetTarget}</ThemedText>
              <ThemedText style={styles.bigTotal}>/ {summary.membersCounted}</ThemedText>
            </>
          ) : (
            // With nobody counted, "0 / 0" would read like a failed week, so show a dash instead.
            <ThemedText style={[styles.bigNumber, styles.emptyNumber]}>–</ThemedText>
          )}
        </View>
        <ThemedText style={styles.caption}>Members met target</ThemedText>
      </View>
      {trend && <ThemedText style={styles.trend}>{trend}</ThemedText>}
      {crewWorkout && <ThemedText style={styles.crewWorkout}>{crewWorkout}</ThemedText>}

      <View style={styles.members}>
        {members.map((member) => (
          <View key={member.uid} style={styles.memberRow}>
            <View style={styles.memberName}>
              <ThemedText style={styles.name} numberOfLines={1}>{member.displayName}</ThemedText>
              {member.streakWeeks >= 2 && (
                <ThemedText style={styles.streak}>{member.streakWeeks}-week streak</ThemedText>
              )}
            </View>
            <View style={styles.status}>
              {member.metTarget && !member.isDeloadWeek && !member.isPracticeWeek && (
                <Feather name="check" size={14} color={Colors.accent.primary} />
              )}
              <ThemedText style={styles.statusText}>{getRecapMemberStatus(member)}</ThemedText>
            </View>
          </View>
        ))}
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
  trend: { fontSize: 12, color: Colors.icon },
  crewWorkout: { fontSize: 13, color: Colors.text.secondary },
  members: { gap: 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: Colors.cardBorder },
  memberRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  memberName: { flex: 1, gap: 2 },
  name: { fontSize: 14, fontFamily: Typography.family.primary.bold },
  streak: { fontSize: 11, color: Colors.icon },
  status: { flexDirection: "row", alignItems: "center", gap: 6 },
  statusText: { fontSize: 12, color: Colors.text.secondary },
});
