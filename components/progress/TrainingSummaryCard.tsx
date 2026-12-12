import { ThemedText } from "@/components/themed-text";
import { Colors, Typography } from "@/constants/theme";
import { TrainingSummary } from "@/lib/utils/progress";
import { StyleSheet, View } from "react-native";

/** Workouts, active days and adherence for the selected range. */
export default function TrainingSummaryCard({ summary }: { summary: TrainingSummary }) {
  const stats = [
    { label: "Workouts", value: String(summary.workouts) },
    { label: "Active Days", value: String(summary.activeDays) },
    // No finished official weeks yet, so there is nothing to measure.
    { label: "Adherence", value: summary.adherence == null ? "—" : `${summary.adherence}%`, highlight: true },
  ];

  return (
    <View style={styles.card}>
      <ThemedText style={styles.title}>TRAINING SUMMARY</ThemedText>
      <View style={styles.row}>
        {stats.map((stat, index) => (
          <View key={stat.label} style={[styles.stat, index > 0 && styles.divider]} accessible
            accessibilityLabel={`${stat.label}: ${stat.value === "—" ? "not enough data yet" : stat.value}`}>
            <ThemedText style={[styles.value, stat.highlight && styles.highlight]}>{stat.value}</ThemedText>
            <ThemedText style={styles.label}>{stat.label}</ThemedText>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: Colors.background.secondary,
    borderColor: Colors.cardBorder,
    borderWidth: 1,
    borderRadius: 12,
    padding: 20,
    gap: 14,
  },
  title: {
    fontFamily: Typography.family.secondary.semibold,
    fontSize: 9,
    letterSpacing: 1.98,
    color: Colors.icon,
  },
  row: {
    flexDirection: "row",
  },
  stat: {
    flex: 1,
    alignItems: "center",
    gap: 2,
  },
  divider: {
    borderLeftWidth: 1,
    borderLeftColor: Colors.inputBorder,
  },
  value: {
    fontFamily: Typography.family.primary.bold,
    fontSize: 26,
    lineHeight: 32,
  },
  highlight: {
    color: Colors.accent.primary,
  },
  label: {
    fontSize: 12,
    color: Colors.text.secondary,
  },
});
