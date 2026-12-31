import ExerciseRecordRow from "@/components/exercises/ExerciseRecordRow";
import { ThemedText } from "@/components/themed-text";
import { EXERCISES } from "@/constants/exercises";
import { Border, Colors, Typography } from "@/constants/theme";
import { useCustomExercises } from "@/hooks/workouts/useCustomExercises";
import { useAllExerciseStats } from "@/hooks/workouts/useExerciseStats";
import type { ExerciseStats } from "@/packages/shared/src/schemas/exerciseStats";
import type { ExerciseMetricType } from "@/packages/shared/src/types/workout";
import { useUserStore } from "@/stores/user-store";
import { toCustomExerciseId } from "@builtmode/shared";
import { FontAwesome6, MaterialIcons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, StyleSheet, TextInput, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

/** What a row needs. Exercises the user has never logged have no records. */
type ExerciseListItem = Pick<ExerciseStats, "exerciseId" | "name" | "records"> & {
  metricType: ExerciseMetricType;
  /** Replaces the line under the name when there is no PR to describe. */
  detail?: string;
};

const formatSessions = (count: number) => `${count} ${count === 1 ? "session" : "sessions"}`;

/**
 * Every exercise the user has logged with its headline PR, most recently trained first.
 * Searching also finds built-in and custom exercises not logged yet, listed after the logged ones.
 * Completion-only activities such as yoga never set PRs, so they appear only in a search, once logged.
 * Opened from Profile and the Progress tab. `search=true` opens it with the keyboard up.
 */
export default function PersonalRecords() {
  const router = useRouter();
  const { search } = useLocalSearchParams<{ search?: string }>();
  const uid = useUserStore((state) => state.user?.uid) ?? "";
  const query = useAllExerciseStats(uid);
  const { exercises: customExercises } = useCustomExercises(uid, true);
  const [searchText, setSearchText] = useState("");

  const items = useMemo((): ExerciseListItem[] => {
    const logged = query.data ?? [];
    const term = searchText.trim().toLowerCase();
    if (!term) return logged.filter((stats) => stats.metricType !== "completion");

    const matches = (name: string) => name.toLowerCase().includes(term);
    const loggedIds = new Set(logged.map((item) => item.exerciseId));
    const library = [
      ...EXERCISES.map((exercise) => ({ exerciseId: exercise.id, name: exercise.name, metricType: exercise.defaultMetricType })),
      ...customExercises.map((exercise) => ({
        exerciseId: toCustomExerciseId(exercise.id),
        name: exercise.name,
        metricType: exercise.metricType,
      })),
    ]
      .filter(
        (exercise) =>
          exercise.metricType !== "completion" && !loggedIds.has(exercise.exerciseId) && matches(exercise.name),
      )
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((exercise) => ({ ...exercise, records: {}, detail: "Not logged yet" }));

    const loggedMatches = logged
      .filter((stats) => matches(stats.name))
      .map((stats) => ({
        ...stats,
        detail: stats.metricType === "completion" ? formatSessions(stats.totalSessions) : undefined,
      }));
    return [...loggedMatches, ...library];
  }, [query.data, customExercises, searchText]);

  const emptyMessage = searchText.trim()
    ? `No exercises match "${searchText.trim()}".`
    : "Finish a workout and your personal records will show up here.";

  return (
    <SafeAreaView style={styles.screen} edges={["top"]}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.iconContainer} onPress={() => router.back()} accessibilityLabel="Back">
          <FontAwesome6 name="arrow-left" size={14} color={Colors.gray} />
        </TouchableOpacity>
        <ThemedText style={styles.headerText}>PERSONAL RECORDS</ThemedText>
        <View style={styles.headerSpacer} />
      </View>
      <FlatList
        data={items}
        keyExtractor={(stats) => stats.exerciseId}
        renderItem={({ item }) => <ExerciseRecordRow stats={item} detail={item.detail} />}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        ListHeaderComponent={
          <View style={styles.listHeader}>
            <View style={styles.search}>
              <MaterialIcons name="search" size={18} color={Colors.text.secondary} />
              <TextInput
                style={styles.searchInput}
                value={searchText}
                onChangeText={setSearchText}
                placeholder="Search your exercises"
                placeholderTextColor={Colors.text.secondary}
                accessibilityLabel="Search your exercises"
                autoFocus={search === "true"}
                autoCorrect={false}
                returnKeyType="search"
                clearButtonMode="while-editing"
              />
            </View>
            <ThemedText style={styles.subtitle}>
              {searchText.trim() ? "Your exercises first, then the full library" : "Most recently trained first"}
            </ThemedText>
          </View>
        }
        ListEmptyComponent={
          query.isPending ? (
            <ActivityIndicator color={Colors.icon} accessibilityLabel="Loading personal records" />
          ) : query.isError ? (
            <Pressable accessibilityRole="button" onPress={() => void query.refetch()}>
              <ThemedText style={styles.muted}>Unable to load personal records. Tap to retry.</ThemedText>
            </Pressable>
          ) : (
            <ThemedText style={styles.muted}>{emptyMessage}</ThemedText>
          )
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: Colors.background.primary,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 24,
    height: 65,
    borderBottomWidth: 1,
    borderBottomColor: "#15181c49",
  },
  headerText: {
    fontSize: 16,
    lineHeight: 24,
    letterSpacing: 0.4,
    fontFamily: Typography.family.primary.semibold,
  },
  iconContainer: {
    width: 40,
    height: 40,
    backgroundColor: Colors.background.secondary,
    borderColor: Colors.cardBorder,
    borderWidth: 1,
    borderRadius: Border.radius.md,
    justifyContent: "center",
    alignItems: "center",
  },
  headerSpacer: {
    width: 40,
  },
  content: {
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 40,
  },
  listHeader: {
    gap: 14,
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
  },
  searchInput: {
    flex: 1,
    paddingVertical: 12,
    fontSize: 14,
    color: Colors.text.primary,
  },
  subtitle: {
    fontSize: 12,
    color: Colors.text.secondary,
    fontFamily: Typography.family.secondary.regular,
    marginBottom: 14,
  },
  separator: {
    height: 10,
  },
  muted: {
    fontSize: 12,
    color: Colors.text.secondary,
    textAlign: "center",
  },
});
