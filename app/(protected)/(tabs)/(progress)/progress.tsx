import ExerciseProgressSection from "@/components/progress/ExerciseProgressSection";
import ModeScoreTrendChart from "@/components/progress/ModeScoreTrendChart";
import MusclesTrainedCard from "@/components/progress/MusclesTrainedCard";
import ProgressRangeSelector from "@/components/progress/ProgressRangeSelector";
import RecentRecordsSection from "@/components/progress/RecentRecordsSection";
import TrainingBreakdownCard from "@/components/progress/TrainingBreakdownCard";
import TrainingSummaryCard from "@/components/progress/TrainingSummaryCard";
import WeeklyConsistencyChart from "@/components/progress/WeeklyConsistencyChart";
import { ThemedText } from "@/components/themed-text";
import { Colors, Typography } from "@/constants/theme";
import { useProgressData } from "@/hooks/progress/useProgressData";
import { ProgressRange } from "@/lib/utils/progress";
import { useUserStore } from "@/stores/user-store";
import { MaterialIcons } from "@expo/vector-icons";
import { QueryClient, useQueryClient } from "@tanstack/react-query";
import { useIsFocused } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

/**
 * Queries to refetch, across both the Consistency and Performance sections.
 * Muscles Trained is left out: it reloads itself when "user-stats" shows a new workout.
 */
const PROGRESS_QUERY_KEYS = [
  "progress-weeks",
  "progress-months",
  "user-stats",
  "exercise-recent-records",
  "exercise-most-trained",
  "progress-workout-types",
];

/** Refetches what is on screen. `active` skips ranges the user viewed earlier. */
const refreshProgress = (queryClient: QueryClient) =>
  Promise.all(PROGRESS_QUERY_KEYS.map((key) => queryClient.refetchQueries({ queryKey: [key], type: "active" })));

/** The Progress tab: whether the user is becoming more consistent and a better athlete. */
const Progress = () => {
  const uid = useUserStore((state) => state.user?.uid);
  const queryClient = useQueryClient();
  const isFocused = useIsFocused();
  const [range, setRange] = useState<ProgressRange>("12W");
  const [refreshing, setRefreshing] = useState(false);
  const { data, isLoading, isError, refetch } = useProgressData(range);

  // Tabs stay mounted, so without this a workout finished elsewhere would not show up here.
  // useIsFocused also re-renders the screen, which moves the date range on if a new day or week began.
  useEffect(() => {
    if (isFocused) void refreshProgress(queryClient);
  }, [isFocused, queryClient]);

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshProgress(queryClient);
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <View style={styles.header}>
        <ThemedText style={styles.headerText}>Progress</ThemedText>
        <ThemedText style={styles.tagline}>The work adds up.</ThemedText>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            colors={[Colors.accent.primary]}
            tintColor={Colors.accent.primary}
          />
        }
      >
        <ProgressRangeSelector value={range} onChange={setRange} />

        {isLoading ? (
          <ActivityIndicator style={styles.status} color={Colors.icon} accessibilityLabel="Loading progress" />
        ) : isError || !data ? (
          <Pressable accessibilityRole="button" onPress={() => void refetch()} style={styles.status}>
            <ThemedText style={styles.error}>Unable to load your progress. Tap to retry.</ThemedText>
          </Pressable>
        ) : (
          <>
            <View style={styles.rangeLabel}>
              <MaterialIcons name="calendar-today" size={12} color={Colors.text.secondary} />
              <ThemedText style={styles.rangeLabelText}>{data.rangeLabel}</ThemedText>
            </View>

            <TrainingSummaryCard summary={data.summary} />

            <ThemedText style={styles.sectionTitle}>CONSISTENCY</ThemedText>
            {/* Keyed by range so a tapped point or bar resets when the range changes. */}
            <ModeScoreTrendChart key={`score-${range}`} trend={data.modeScore} />
            <WeeklyConsistencyChart key={`consistency-${range}`} chart={data.consistency} />
          </>
        )}

        {/* Performance loads on its own, so it still shows if the consistency data fails. */}
        {uid ? (
          <>
            <ThemedText style={styles.sectionTitle}>PERFORMANCE</ThemedText>
            <RecentRecordsSection uid={uid} />
            <ExerciseProgressSection uid={uid} />
            <TrainingBreakdownCard range={range} />
            <MusclesTrainedCard range={range} />
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
};

export default Progress;

const styles = StyleSheet.create({
  container: {
    backgroundColor: Colors.background.primary,
    flex: 1,
  },
  header: {
    paddingHorizontal: 24,
    borderBottomWidth: 1,
    borderBottomColor: "#15181c49",
    alignItems: "center",
    justifyContent: "center",
    height: 65,
    gap: 2,
  },
  headerText: {
    fontSize: 16,
    lineHeight: 24,
    letterSpacing: 0.4,
    fontFamily: Typography.family.primary.semibold,
  },
  tagline: {
    fontSize: 11,
    color: Colors.text.secondary,
  },
  content: {
    paddingHorizontal: 24,
    paddingTop: 20,
    paddingBottom: 34,
    gap: 16,
  },
  status: {
    paddingVertical: 40,
    alignItems: "center",
  },
  error: {
    color: Colors.icon,
    fontSize: 13,
  },
  rangeLabel: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    marginTop: -6,
  },
  rangeLabelText: {
    fontSize: 12,
    color: Colors.text.secondary,
  },
  sectionTitle: {
    fontFamily: Typography.family.secondary.semibold,
    fontSize: 9,
    letterSpacing: 1.98,
    color: Colors.icon,
    marginTop: 6,
  },
});
