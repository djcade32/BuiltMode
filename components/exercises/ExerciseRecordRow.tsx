import { ThemedText } from "@/components/themed-text";
import { Colors, Typography } from "@/constants/theme";
import { getRecordSummary } from "@/lib/utils/exerciseRecordDisplay";
import type { ExerciseStats } from "@/packages/shared/src/schemas/exerciseStats";
import { useRouter } from "expo-router";
import { StyleSheet, TouchableOpacity, View } from "react-native";

type Props = {
  stats: ExerciseStats;
};

/** One exercise and its headline PR. Opens the exercise's PR screen. */
const ExerciseRecordRow = ({ stats }: Props) => {
  const router = useRouter();
  const summary = getRecordSummary(stats);

  return (
    <TouchableOpacity
      activeOpacity={0.85}
      style={styles.container}
      accessibilityRole="button"
      accessibilityLabel={`View ${stats.name} records`}
      onPress={() =>
        router.push({
          pathname: "/exercise/[exerciseId]",
          params: { exerciseId: stats.exerciseId, name: stats.name, metricType: stats.metricType },
        })
      }
    >
      <View style={styles.content}>
        <ThemedText style={styles.name} numberOfLines={1}>
          {stats.name}
        </ThemedText>
        {summary ? (
          <ThemedText style={styles.detail} numberOfLines={1}>
            {summary.detail}
          </ThemedText>
        ) : null}
      </View>
      {summary ? (
        <View style={styles.valueContainer}>
          <ThemedText style={styles.value}>{summary.value}</ThemedText>
          <ThemedText style={styles.unit}>{summary.unitLabel}</ThemedText>
        </View>
      ) : null}
    </TouchableOpacity>
  );
};

export default ExerciseRecordRow;

const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    backgroundColor: Colors.background.secondary,
    borderColor: Colors.cardBorder,
    borderWidth: 1,
    borderRadius: 20,
    paddingVertical: 16,
    paddingHorizontal: 18,
  },
  content: {
    flex: 1,
    minWidth: 0,
    gap: 6,
  },
  name: {
    fontSize: 16,
    fontFamily: Typography.family.primary.semibold,
  },
  detail: {
    fontSize: 12,
    color: Colors.text.secondary,
    fontFamily: Typography.family.secondary.regular,
  },
  valueContainer: {
    alignItems: "flex-end",
    gap: 2,
  },
  value: {
    fontSize: 22,
    lineHeight: 28,
    color: Colors.accent.primary,
    fontFamily: Typography.family.primary.bold,
  },
  unit: {
    fontSize: 10,
    letterSpacing: 1,
    color: Colors.text.secondary,
    fontFamily: Typography.family.secondary.regular,
  },
});
