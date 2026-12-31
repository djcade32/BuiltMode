import { ThemedText } from "@/components/themed-text";
import { Colors, Typography } from "@/constants/theme";
import { StyleSheet, View } from "react-native";

type Props = {
  label: string;
  /** Shown on the right, such as "3 workouts". */
  detail: string;
  /** How much of the bar to fill, from 0 to 1. */
  fill: number;
  accessibilityLabel: string;
};

/** One labeled bar in a Progress card. */
export default function BreakdownRow({ label, detail, fill, accessibilityLabel }: Props) {
  return (
    <View style={styles.row} accessible accessibilityLabel={accessibilityLabel}>
      <View style={styles.rowText}>
        <ThemedText style={styles.label}>{label}</ThemedText>
        <ThemedText style={styles.detail}>{detail}</ThemedText>
      </View>
      <View style={styles.track}>
        <View style={[styles.bar, { width: `${fill * 100}%` }]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { gap: 6 },
  rowText: { flexDirection: "row", justifyContent: "space-between" },
  label: { fontSize: 13, fontFamily: Typography.family.primary.medium },
  detail: { fontSize: 12, color: Colors.text.secondary, fontFamily: Typography.family.secondary.regular },
  track: { height: 6, borderRadius: 3, backgroundColor: Colors.inputBorder, overflow: "hidden" },
  bar: { height: 6, borderRadius: 3, backgroundColor: Colors.accent.primary },
});
