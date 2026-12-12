import { ThemedText } from "@/components/themed-text";
import { Colors, Typography } from "@/constants/theme";
import { useTrainingBreakdown } from "@/hooks/progress/useTrainingBreakdown";
import { ProgressRange } from "@/lib/utils/progress";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";

/** How the user's workouts in the range split across workout types. Informational only, never a judgement. */
export default function TrainingBreakdownCard({ range }: { range: ProgressRange }) {
  const query = useTrainingBreakdown(range);
  const breakdown = query.data;
  // Bars are scaled to the most common type so the top bar is always full width.
  const maxCount = breakdown?.rows[0]?.count ?? 0;

  return (
    <View style={styles.card}>
      <View style={styles.headerText}>
        <ThemedText style={styles.title}>Training Breakdown</ThemedText>
        <ThemedText style={styles.subtitle}>Workouts by training type</ThemedText>
      </View>

      {query.isPending ? (
        <ActivityIndicator color={Colors.icon} accessibilityLabel="Loading training breakdown" />
      ) : query.isError || !breakdown ? (
        <Pressable accessibilityRole="button" onPress={() => void query.refetch()}>
          <ThemedText style={styles.muted}>Unable to load your training breakdown. Tap to retry.</ThemedText>
        </Pressable>
      ) : !breakdown.total ? (
        <ThemedText style={styles.muted}>No workouts in this range yet.</ThemedText>
      ) : (
        breakdown.rows.map((row) => (
          <View
            key={row.type}
            style={styles.row}
            accessible
            accessibilityLabel={`${row.label}: ${row.count} ${row.count === 1 ? "workout" : "workouts"}, ${row.percent}%`}
          >
            <View style={styles.rowText}>
              <ThemedText style={styles.label}>{row.label}</ThemedText>
              <ThemedText style={styles.count}>
                {`${row.percent}% · ${row.count} ${row.count === 1 ? "workout" : "workouts"}`}
              </ThemedText>
            </View>
            <View style={styles.track}>
              <View style={[styles.bar, { width: `${(row.count / maxCount) * 100}%` }]} />
            </View>
          </View>
        ))
      )}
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
  headerText: {
    gap: 2,
  },
  title: {
    fontFamily: Typography.family.primary.bold,
    fontSize: 17,
  },
  subtitle: {
    fontSize: 12,
    color: Colors.text.secondary,
  },
  row: {
    gap: 6,
  },
  rowText: {
    flexDirection: "row",
    justifyContent: "space-between",
  },
  label: {
    fontSize: 13,
    fontFamily: Typography.family.primary.medium,
  },
  count: {
    fontSize: 12,
    color: Colors.text.secondary,
    fontFamily: Typography.family.secondary.regular,
  },
  track: {
    height: 6,
    borderRadius: 3,
    backgroundColor: Colors.inputBorder,
    overflow: "hidden",
  },
  bar: {
    height: 6,
    borderRadius: 3,
    backgroundColor: Colors.accent.primary,
  },
  muted: {
    color: Colors.text.secondary,
    fontSize: 13,
  },
});
