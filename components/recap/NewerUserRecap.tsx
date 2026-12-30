import { RecapStats, WeekBlock, type RecapStat } from "@/components/recap/RecapSlides";
import { ThemedText } from "@/components/themed-text";
import ThemedButton from "@/components/ui/ThemedButton";
import { Colors, Typography } from "@/constants/theme";
import { getStagger, useDelayedTap } from "@/hooks/useRecapMotion";
import { formatRecapDate, getCountedWeeks, getWeeksMet, pluralize } from "@/lib/utils/yearRecap";
import type { RecapWeek, YearRecap } from "@builtmode/shared/schemas/yearRecap";
import { StyleSheet, View } from "react-native";

const WEEK_STEP_MS = 120;

/** The weeks fill in one by one, with a light tap on the last. */
const FirstWeeks = ({ weeks }: { weeks: RecapWeek[] }) => {
  const getDelay = (index: number) => getStagger(index, weeks.length, WEEK_STEP_MS);
  useDelayedTap(getDelay(weeks.length - 1));
  return (
    <View style={styles.weeks}>
      {weeks.map(({ weekId, result }, index) => (
        <WeekBlock key={weekId} result={result} height={104} delay={getDelay(index)} />
      ))}
    </View>
  );
};

/** The whole recap on one screen, for someone who hasn't trained long enough to fill a story. */
export default function NewerUserRecap({ recap, onShare }: { recap: YearRecap; onShare: () => void }) {
  const { weeks, startDateKey, activeDateKeys, workouts, endingStreak, topExercise } = recap;
  const counted = getCountedWeeks(weeks).length;
  const stats: RecapStat[] = [
    { label: "Active days", value: String(activeDateKeys.length) },
    { label: "Workouts", value: String(workouts) },
    ...(endingStreak > 0 ? [{ label: "Current streak", value: pluralize(endingStreak, "week") }] : []),
    ...(topExercise ? [{ label: "Top exercise", value: topExercise.name, note: pluralize(topExercise.sessions, "session") }] : []),
  ];

  return (
    <>
      <ThemedText style={styles.headline} accessibilityRole="header">
        {weeks.length === 0 ? "YOU’VE\nSTARTED" : weeks.length === 1 ? "YOUR FIRST\nWEEK" : `YOUR FIRST\n${weeks.length} WEEKS`}
      </ThemedText>
      <ThemedText style={styles.body}>
        You started on {formatRecapDate(startDateKey)}. Here’s what you’ve built so far.
      </ThemedText>
      {weeks.length > 0 ? <FirstWeeks weeks={weeks} /> : null}
      {counted > 0 ? (
        <ThemedText style={styles.target}>{getWeeksMet(weeks)} of {pluralize(counted, "week")} on target</ThemedText>
      ) : null}
      <View style={styles.spacer} />
      <RecapStats stats={stats} />
      <ThemedButton title="SHARE MY START" onPress={onShare} style={styles.button} />
    </>
  );
}

const styles = StyleSheet.create({
  headline: { fontFamily: Typography.family.tertiary.regular, fontSize: 42, lineHeight: 47, letterSpacing: -0.5 },
  body: { fontSize: 16, lineHeight: 24, color: Colors.gray, marginTop: 14 },
  weeks: { flexDirection: "row", gap: 8, marginTop: 28 },
  target: { fontFamily: Typography.family.primary.bold, fontSize: 18, marginTop: 14 },
  spacer: { flex: 1, minHeight: 24 },
  button: { marginTop: 12 },
});
