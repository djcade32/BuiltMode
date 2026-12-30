import { Colors, Typography } from "@/constants/theme";
import { getStagger, useEntrance } from "@/hooks/useRecapMotion";
import { getDayRows, type RecapDayRow } from "@/lib/utils/yearRecap";
import type { YearRecap } from "@builtmode/shared/schemas/yearRecap";
import { StyleSheet, Text, View } from "react-native";
import Animated, { useAnimatedStyle } from "react-native-reanimated";

const DAYS = Array.from({ length: 31 }, (_, index) => index);

type Props = {
  recap: YearRecap;
  rowHeight: number;
  fontSize?: number;
  /** Shows this month's label and count in white. */
  highlightMonth?: number;
  /** Fills in month by month. The share card leaves this off, since it is saved as an image. */
  animated?: boolean;
};

type RowProps = {
  row: RecapDayRow;
  rowHeight: number;
  fontSize: number;
  highlighted: boolean;
  /** When to appear, in milliseconds. Left out when the grid isn't animated. */
  delay?: number;
};

const DayRow = ({ row: { label, days, activeDays }, rowHeight, fontSize, highlighted, delay }: RowProps) => {
  const progress = useEntrance(delay);
  const entrance = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ translateX: (progress.value - 1) * 16 }],
  }));
  const textStyle = [styles.text, { fontSize }, highlighted && styles.highlight];
  return (
    <Animated.View style={[styles.row, entrance]}>
      {/* The columns have fixed widths, so these labels ignore the phone's text size. */}
      <Text allowFontScaling={false} style={[textStyle, { width: fontSize * 2.4 }]}>{label}</Text>
      {DAYS.map((day) => (
        // Shorter months keep empty spaces at the end so the days line up.
        <View key={day} style={[styles.day, { height: rowHeight },
          day < days.length && (days[day] ? styles.active : styles.inactive)]} />
      ))}
      <Text allowFontScaling={false} style={[textStyle, styles.count, { width: fontSize * 1.9 }]}>{activeDays}</Text>
    </Animated.View>
  );
};

/** Every day of the year since the user started, one row per month, with training days in gold. */
export default function RecapDayGrid({ recap, rowHeight, fontSize = 12, highlightMonth, animated = false }: Props) {
  const rows = getDayRows(recap);
  return (
    <View
      style={styles.grid}
      accessible
      accessibilityRole="image"
      accessibilityLabel={`Active days by month: ${rows.map((row) => `${row.label} ${row.activeDays}`).join(", ")}`}
    >
      {rows.map((row, index) => (
        <DayRow
          key={row.month}
          row={row}
          rowHeight={rowHeight}
          fontSize={fontSize}
          highlighted={row.month === highlightMonth}
          delay={animated ? getStagger(index, rows.length, 70) : undefined}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { gap: 3.5 },
  row: { flexDirection: "row", alignItems: "center", gap: 1.5 },
  text: { fontFamily: Typography.family.primary.regular, color: Colors.gray },
  highlight: { fontFamily: Typography.family.primary.bold, color: Colors.text.primary },
  count: { textAlign: "right", fontVariant: ["tabular-nums"] },
  day: { flex: 1, borderRadius: 1.5 },
  active: { backgroundColor: Colors.accent.primary },
  inactive: { backgroundColor: "#22262C" },
});
