import { RunCardBackground } from "@/components/workout/RunSignatureCard";
import { CardText, ShareCardFooter, shareCardStyles } from "@/components/workout/WorkoutShareCard";
import { Colors, Typography } from "@/constants/theme";
import type { ShareCardRun, ShareCardWeek } from "@/lib/utils/buildWorkoutShareCard";
import { forwardRef } from "react";
import { StyleSheet, View } from "react-native";

const WeekProgress = ({ week }: { week: ShareCardWeek }) => {
  if (week.kind === "practice") {
    return (
      <View style={styles.week}>
        <CardText style={shareCardStyles.eyebrow}>PRACTICE WEEK</CardText>
        <CardText style={styles.practice}>BUILDING THE HABIT</CardText>
      </View>
    );
  }

  return (
    <View style={styles.week}>
      <CardText style={shareCardStyles.eyebrow}>
        {week.activeDays >= week.targetDays ? "WEEKLY TARGET MET" : "WEEKLY TARGET"}
      </CardText>
      <View style={styles.weekRow}>
        <CardText style={styles.days}>
          {week.activeDays}
          <CardText style={styles.targetDays}>/{week.targetDays}</CardText>
        </CardText>
        <CardText style={styles.label}>{week.streakWeeks > 0 ? `${week.streakWeeks}-WEEK STREAK` : "DAYS"}</CardText>
      </View>
      <View style={styles.bars}>
        {Array.from({ length: week.targetDays }, (_, index) => (
          <View key={index} style={[styles.bar, index < week.activeDays && styles.barOn]} />
        ))}
      </View>
    </View>
  );
};

type Props = {
  run: ShareCardRun;
  week?: ShareCardWeek;
  handle?: string;
  /** Called once the logo has loaded, so the image isn't captured without it. */
  onReady?: () => void;
};

/** Share image for a run without pace bars, such as a treadmill run: the distance, and the week it counted toward. */
const RunCommitmentCard = forwardRef<View, Props>(({ run, week, handle, onReady }, ref) => (
  <View ref={ref} collapsable={false} style={shareCardStyles.card}>
    <RunCardBackground />
    <CardText style={styles.distance} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.5}>
      {run.distance}
    </CardText>
    <CardText style={styles.unit}>{run.unit}</CardText>
    <View style={styles.stats}>
      {run.stats.map(({ label, value }) => (
        <View key={label} style={styles.stat}>
          <CardText style={styles.statValue}>{value}</CardText>
          <CardText style={styles.label}>{label}</CardText>
        </View>
      ))}
    </View>
    {week ? <WeekProgress week={week} /> : null}
    <ShareCardFooter handle={handle} onReady={onReady} />
  </View>
));

RunCommitmentCard.displayName = "RunCommitmentCard";
export default RunCommitmentCard;

const styles = StyleSheet.create({
  // The line is taller than the digits so iOS doesn't clip them.
  distance: {
    fontFamily: Typography.family.tertiary.regular,
    fontSize: 100,
    lineHeight: 112,
    letterSpacing: -3,
    includeFontPadding: false,
    color: Colors.text.primary,
    marginTop: -12,
  },
  unit: {
    fontFamily: Typography.family.primary.semibold,
    fontSize: 11,
    letterSpacing: 4,
    color: Colors.text.secondary,
  },
  stats: { flexDirection: "row", marginTop: 22 },
  stat: { flex: 1 },
  statValue: { fontFamily: Typography.family.secondary.bold, fontSize: 24, color: Colors.text.primary },
  label: {
    fontFamily: Typography.family.primary.semibold,
    fontSize: 9,
    letterSpacing: 1,
    color: Colors.text.secondary,
    marginTop: 2,
  },
  week: {
    position: "absolute",
    left: 32,
    right: 32,
    bottom: 76,
    borderTopWidth: 1,
    borderTopColor: Colors.inputBorder,
    paddingTop: 16,
  },
  weekRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end", marginTop: 4 },
  days: {
    fontFamily: Typography.family.tertiary.regular,
    fontSize: 34,
    lineHeight: 42,
    color: Colors.text.primary,
  },
  targetDays: { color: Colors.accent.primary },
  bars: { flexDirection: "row", gap: 6, marginTop: 8 },
  bar: { flex: 1, height: 7, borderRadius: 4, backgroundColor: Colors.inputBorder },
  barOn: { backgroundColor: Colors.accent.primary },
  practice: {
    fontFamily: Typography.family.tertiary.regular,
    fontSize: 20,
    lineHeight: 28,
    color: Colors.text.primary,
    marginTop: 6,
  },
});
