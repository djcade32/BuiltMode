import ExerciseRecordRow from "@/components/exercises/ExerciseRecordRow";
import { ThemedText } from "@/components/themed-text";
import { Border, Colors, Typography } from "@/constants/theme";
import { useMostTrainedExercises } from "@/hooks/workouts/useExerciseStats";
import { FontAwesome6, MaterialIcons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";

/** A way into any exercise's PR screen: search all exercises, or tap one of the most trained. */
export default function ExerciseProgressSection({ uid }: { uid: string }) {
  const router = useRouter();
  const query = useMostTrainedExercises(uid);
  const items = query.data ?? [];

  return (
    <View style={styles.section}>
      <View style={styles.header}>
        <ThemedText style={styles.title}>Exercise Progress</ThemedText>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="View all exercises"
          hitSlop={10}
          style={styles.link}
          onPress={() => router.push("/personalRecords")}
        >
          <ThemedText style={styles.linkText}>VIEW ALL</ThemedText>
          <FontAwesome6 name="arrow-right" size={9} color={Colors.icon} />
        </Pressable>
      </View>

      {/* Opens the full list with the keyboard up, rather than searching inside this screen. */}
      <Pressable
        accessibilityRole="search"
        accessibilityLabel="Search your exercises"
        style={styles.search}
        onPress={() => router.push({ pathname: "/personalRecords", params: { search: "true" } })}
      >
        <MaterialIcons name="search" size={18} color={Colors.text.secondary} />
        <ThemedText style={styles.searchText}>Search your exercises</ThemedText>
      </Pressable>

      {query.isPending ? (
        <ActivityIndicator color={Colors.icon} accessibilityLabel="Loading most trained exercises" />
      ) : query.isError ? (
        <Pressable accessibilityRole="button" onPress={() => void query.refetch()}>
          <ThemedText style={styles.muted}>Unable to load your exercises. Tap to retry.</ThemedText>
        </Pressable>
      ) : !items.length ? (
        <ThemedText style={styles.muted}>Log a workout to see your exercises here.</ThemedText>
      ) : (
        <>
          <ThemedText style={styles.label}>MOST TRAINED</ThemedText>
          {items.map((stats) => (
            <ExerciseRecordRow
              key={stats.exerciseId}
              stats={stats}
              detail={`${stats.totalSessions} ${stats.totalSessions === 1 ? "session" : "sessions"}`}
            />
          ))}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: 12,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  title: {
    fontFamily: Typography.family.primary.bold,
    fontSize: 17,
  },
  link: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  linkText: {
    fontFamily: Typography.family.secondary.semibold,
    fontSize: 9,
    letterSpacing: 1.98,
    color: Colors.icon,
  },
  search: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: Colors.input,
    borderColor: Colors.inputBorder,
    borderWidth: 1,
    borderRadius: Border.radius.md,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  searchText: {
    fontSize: 14,
    color: Colors.text.secondary,
  },
  label: {
    fontFamily: Typography.family.secondary.semibold,
    fontSize: 9,
    letterSpacing: 1.98,
    color: Colors.icon,
    marginTop: 4,
  },
  muted: {
    color: Colors.text.secondary,
    fontSize: 13,
  },
});
