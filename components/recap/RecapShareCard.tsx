import RecapDayGrid from "@/components/recap/RecapDayGrid";
import { CardText, ShareCardFooter, shareCardStyles } from "@/components/workout/WorkoutShareCard";
import { Colors, Typography } from "@/constants/theme";
import { getDayRows, getWeeksMet } from "@/lib/utils/yearRecap";
import type { YearRecap } from "@builtmode/shared/schemas/yearRecap";
import { forwardRef } from "react";
import { StyleSheet, View } from "react-native";

/** Height the day grid can use, including the gaps between its rows. */
const GRID_HEIGHT = 168;
const GRID_GAP = 3.5;
/** Someone with one or two months would otherwise get oversized blocks. */
const MAX_ROW_HEIGHT = 28;

type Props = {
  recap: YearRecap;
  handle?: string;
  /** Called once the logo has loaded, so the image isn't captured without it. */
  onReady?: () => void;
};

/** Share image for the year. It leaves out missed weeks, which are the user's own business. */
const RecapShareCard = forwardRef<View, Props>(({ recap, handle, onReady }, ref) => {
  const { year, activeDateKeys, weeks, bestStreak, recordCount } = recap;
  const rowHeight = Math.min(MAX_ROW_HEIGHT, GRID_HEIGHT / getDayRows(recap).length - GRID_GAP);
  const met = getWeeksMet(weeks);
  const stats = [
    { value: met, label: met === 1 ? "week on target" : "weeks on target" },
    { value: bestStreak?.weeks ?? 0, label: "week streak" },
    { value: recordCount, label: recordCount === 1 ? "PR" : "PRs" },
  ].filter((stat) => stat.value > 0);

  return (
    <View ref={ref} collapsable={false} style={[shareCardStyles.card, styles.card]}>
      <View style={styles.headline}>
        <CardText style={styles.count}>{activeDateKeys.length}</CardText>
        <CardText style={styles.label}>{`${activeDateKeys.length === 1 ? "DAY" : "DAYS"}\nBUILT\nIN ${year}`}</CardText>
      </View>
      <RecapDayGrid recap={recap} rowHeight={rowHeight} fontSize={10} />
      {stats.length > 0 ? (
        <View style={styles.stats}>
          {stats.map(({ value, label }) => (
            <View key={label}>
              <CardText style={styles.statValue}>{value}</CardText>
              <CardText style={styles.statLabel}>{label}</CardText>
            </View>
          ))}
        </View>
      ) : null}
      <ShareCardFooter handle={handle} onReady={onReady} />
    </View>
  );
});

RecapShareCard.displayName = "RecapShareCard";
export default RecapShareCard;

const styles = StyleSheet.create({
  card: { paddingTop: 28 },
  headline: { flexDirection: "row", alignItems: "flex-end", gap: 12, marginBottom: 20 },
  // The line is taller than the digits so iOS doesn't clip them; the margins take that space back.
  count: {
    fontFamily: Typography.family.tertiary.regular,
    fontSize: 86,
    lineHeight: 94,
    letterSpacing: -3,
    includeFontPadding: false,
    color: Colors.text.primary,
    marginVertical: -10,
    marginLeft: -3,
  },
  label: { fontFamily: Typography.family.tertiary.regular, fontSize: 19, lineHeight: 21, color: Colors.text.primary },
  stats: {
    position: "absolute",
    left: 32,
    right: 32,
    bottom: 72,
    flexDirection: "row",
    justifyContent: "space-between",
    borderTopWidth: 1,
    borderTopColor: Colors.inputBorder,
    paddingTop: 11,
  },
  statValue: { fontFamily: Typography.family.secondary.bold, fontSize: 20, color: Colors.text.primary },
  statLabel: { fontFamily: Typography.family.primary.regular, fontSize: 11, color: Colors.gray, marginTop: 1 },
});
