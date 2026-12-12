import ExerciseRecordRow from "@/components/exercises/ExerciseRecordRow";
import { ThemedText } from "@/components/themed-text";
import { Colors, Typography } from "@/constants/theme";
import { useRecentRecords } from "@/hooks/workouts/useExerciseStats";
import { getLatestRecordSummary } from "@/lib/utils/exerciseRecordDisplay";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";

/** The exercises with the newest PRs, each showing the record that was beaten. */
export default function RecentRecordsSection({ uid }: { uid: string }) {
  const query = useRecentRecords(uid);
  const items = query.data ?? [];

  return (
    <View style={styles.section}>
      <ThemedText style={styles.title}>Recent Personal Records</ThemedText>
      {query.isPending ? (
        <ActivityIndicator color={Colors.icon} accessibilityLabel="Loading recent personal records" />
      ) : query.isError ? (
        <Pressable accessibilityRole="button" onPress={() => void query.refetch()}>
          <ThemedText style={styles.muted}>Unable to load recent personal records. Tap to retry.</ThemedText>
        </Pressable>
      ) : !items.length ? (
        <ThemedText style={styles.muted}>Beat one of your records and it shows up here.</ThemedText>
      ) : (
        items.map((stats) => (
          <ExerciseRecordRow key={stats.exerciseId} stats={stats} summary={getLatestRecordSummary(stats)} />
        ))
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: 12,
  },
  title: {
    fontFamily: Typography.family.primary.bold,
    fontSize: 17,
  },
  muted: {
    color: Colors.text.secondary,
    fontSize: 13,
  },
});
