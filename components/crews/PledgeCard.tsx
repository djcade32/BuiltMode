import { ThemedText } from "@/components/themed-text";
import { Colors, Typography } from "@/constants/theme";
import { getPledgeResult, getPledgeStage } from "@/lib/crews/pledges";
import { getPledgeExerciseNames, getPledgeGoal } from "@builtmode/shared";
import type { CrewPledge } from "@builtmode/shared";
import { ReactNode } from "react";
import { StyleSheet, View } from "react-native";

type Props = {
  pledge: CrewPledge;
  /** Who made it, shown above the pledge. */
  header: ReactNode;
  isOwn?: boolean;
};

/** One pledge: what was promised, this week's progress and how many weeks were kept. */
export default function PledgeCard({ pledge, header, isOwn = false }: Props) {
  const { timesPerWeek, daysThisWeek, weekNumber, isFinished } = pledge;
  const goal = getPledgeGoal(pledge);
  const result = getPledgeResult(pledge);

  return (
    <View style={[styles.card, isOwn && styles.ownCard]}>
      {header}
      <View style={styles.terms}>
        <ThemedText style={styles.title}>{getPledgeExerciseNames(pledge.exercises)}</ThemedText>
        <ThemedText style={styles.meta}>{goal.charAt(0).toUpperCase() + goal.slice(1)}</ThemedText>
      </View>
      {weekNumber > 0 && !isFinished && (
        <View style={styles.week}>
          <PledgeWeekBar pledge={pledge} />
          <ThemedText style={styles.meta}>{Math.min(daysThisWeek, timesPerWeek)} of {timesPerWeek} this week</ThemedText>
        </View>
      )}
      <View style={styles.footer}>
        <ThemedText style={styles.meta}>{getPledgeStage(pledge)}</ThemedText>
        {result && <ThemedText style={styles.result}>{result}</ThemedText>}
      </View>
    </View>
  );
}

/** One segment for each day pledged this week, filled as the days are done. */
export function PledgeWeekBar({ pledge: { timesPerWeek, daysThisWeek } }: { pledge: CrewPledge }) {
  return (
    <View style={styles.bar}>
      {Array.from({ length: timesPerWeek }, (_, index) => (
        <View key={index} style={[styles.segment, index < daysThisWeek && styles.segmentDone]} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: 12,
    padding: 16,
    backgroundColor: Colors.background.secondary,
    borderColor: Colors.cardBorder,
    borderWidth: 1,
    borderRadius: 12,
  },
  ownCard: { borderColor: "rgba(198, 163, 74, 0.4)" },
  terms: { gap: 4 },
  title: { fontSize: 16, fontFamily: Typography.family.primary.bold },
  meta: { fontSize: 13, color: Colors.text.secondary },
  week: { gap: 8 },
  bar: { flexDirection: "row", gap: 6 },
  segment: { flex: 1, height: 6, borderRadius: 3, backgroundColor: Colors.cardBorder },
  segmentDone: { backgroundColor: Colors.accent.primary },
  footer: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 12,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Colors.cardBorder,
  },
  result: { fontSize: 13, color: Colors.accent.primary, fontFamily: Typography.family.primary.semibold },
});
