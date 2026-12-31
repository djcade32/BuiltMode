import { CardText } from "@/components/workout/WorkoutShareCard";
import { Colors, Typography } from "@/constants/theme";
import { firstLetterToUpperCase } from "@/lib/utils/string";
import type { WorkoutMuscles } from "@/lib/utils/workoutMuscles";
import { StyleSheet, View } from "react-native";

/** Rows the share card has room for. */
const MAX_ROWS = 5;

/** Sets for each main muscle. The longest bar is the muscle with the most sets. */
export default function MuscleBars({ main }: { main: WorkoutMuscles["main"] }) {
  const mostSets = main[0].setCount;
  const moreCount = main.length - MAX_ROWS;

  return (
    <View style={styles.rows}>
      {main.slice(0, MAX_ROWS).map(({ muscle, setCount }) => (
        <View key={muscle} style={styles.row}>
          <View style={styles.labels}>
            <CardText style={styles.muscle}>{firstLetterToUpperCase(muscle)}</CardText>
            <CardText style={styles.count}>
              {setCount}
              <CardText style={styles.unit}> {setCount === 1 ? "set" : "sets"}</CardText>
            </CardText>
          </View>
          <View style={styles.track}>
            <View style={[styles.bar, { width: `${(setCount / mostSets) * 100}%` }]} />
          </View>
        </View>
      ))}
      {moreCount > 0 ? <CardText style={styles.more}>+ {moreCount} more</CardText> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  rows: { gap: 10 },
  row: { gap: 6 },
  labels: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" },
  muscle: {
    fontFamily: Typography.family.primary.semibold,
    fontSize: 13,
    lineHeight: 17,
    color: Colors.text.primary,
  },
  count: {
    fontFamily: Typography.family.secondary.bold,
    fontSize: 13,
    lineHeight: 17,
    color: Colors.accent.primary,
  },
  unit: { fontFamily: Typography.family.secondary.medium, fontSize: 10, color: Colors.text.secondary },
  track: { height: 9, borderRadius: 5, backgroundColor: Colors.inputBorder },
  bar: { height: 9, borderRadius: 5, backgroundColor: Colors.accent.primary },
  more: {
    fontFamily: Typography.family.primary.regular,
    fontSize: 10,
    lineHeight: 14,
    color: Colors.text.secondary,
  },
});
