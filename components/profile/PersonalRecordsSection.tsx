import ExerciseRecordRow from "@/components/exercises/ExerciseRecordRow";
import { ThemedText } from "@/components/themed-text";
import { Colors, Typography } from "@/constants/theme";
import { useExerciseStatsListInfinite } from "@/hooks/workouts/useExerciseStats";
import { useUserStore } from "@/stores/user-store";
import { Feather } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";

const SHOWN_COUNT = 3;
/** Loads extra, so recent completion-only activities such as yoga don't leave the section short. */
const LOADED_COUNT = 20;

/** The 3 most recently trained exercises that can have PRs. Hidden until the user has any. */
export default function PersonalRecordsSection() {
  const uid = useUserStore((state) => state.user?.uid);
  return uid ? <RecordsSection key={uid} uid={uid} /> : null;
}

function RecordsSection({ uid }: { uid: string }) {
  const router = useRouter();
  const query = useExerciseStatsListInfinite(uid, LOADED_COUNT);
  const items = (query.data?.pages[0]?.items ?? [])
    .filter((stats) => stats.metricType !== "completion")
    .slice(0, SHOWN_COUNT);
  if (!query.isPending && !query.isError && !items.length) return null;

  return (
    <View style={styles.section}>
      <View style={styles.header}>
        <ThemedText style={styles.title}>PERSONAL RECORDS</ThemedText>
        {items.length > 0 && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="View all personal records"
            hitSlop={10}
            style={styles.link}
            onPress={() => router.push("/personalRecords")}
          >
            <ThemedText style={styles.title}>VIEW ALL</ThemedText>
            <Feather name="arrow-right" size={9} color={Colors.icon} />
          </Pressable>
        )}
      </View>
      {query.isPending && <ActivityIndicator color={Colors.icon} accessibilityLabel="Loading personal records" />}
      {query.isError && (
        <Pressable accessibilityRole="button" onPress={() => void query.refetch()}>
          <ThemedText style={styles.error}>Unable to load personal records. Tap to retry.</ThemedText>
        </Pressable>
      )}
      {items.map((stats) => (
        <ExerciseRecordRow key={stats.exerciseId} stats={stats} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { marginTop: 6, gap: 12 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  title: {
    fontFamily: Typography.family.secondary.semibold,
    fontSize: 9,
    letterSpacing: 1.98,
    color: Colors.icon,
  },
  link: { flexDirection: "row", alignItems: "center", gap: 4 },
  error: { color: Colors.icon, fontSize: 13, paddingVertical: 12 },
});
