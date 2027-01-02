import ExercisePerformanceItem from "@/components/exercises/ExercisePerformanceItem";
import ExerciseRecordCard from "@/components/exercises/ExerciseRecordCard";
import RecordProgressChart from "@/components/exercises/RecordProgressChart";
import RemoveRecordSheet from "@/components/exercises/RemoveRecordSheet";
import SessionVolumeChart from "@/components/exercises/SessionVolumeChart";
import { ThemedText } from "@/components/themed-text";
import DropdownMenu, { DropdownMenuOption } from "@/components/ui/DropdownMenu";
import { Border, Colors, Typography } from "@/constants/theme";
import { Workout } from "@/functions/src/types/workout";
import {
  useExerciseStats,
  useExerciseWorkoutsInfinite,
  useRecordHistory,
  useUpdateExerciseRecords,
} from "@/hooks/workouts/useExerciseStats";
import {
  formatRecordGain,
  formatRecordSet,
  formatRecordValue,
  formatNumericDate,
  formatShortDate,
  getRecordChartPoints,
  getRecordUnit,
  getRecordValue,
  getSessionRecordTags,
  getSessionVolumePoints,
  isBeforeFreshStart,
  METRIC_TYPE_LABELS,
  RECORD_COLORS,
  RECORD_LABELS,
  RECORD_ORDER,
  RecordSet,
  summarizeSession,
} from "@/lib/utils/exerciseRecordDisplay";
import { firstLetterToUpperCase } from "@/lib/utils/string";
import type { ExerciseMetricType } from "@/packages/shared/src/types/workout";
import type { RecordType } from "@/packages/shared/src/utils/exerciseRecords";
import { useUserStore } from "@/stores/user-store";
import { useWorkoutStore } from "@/stores/workout-store";
import { getExerciseId } from "@builtmode/shared";
import { FontAwesome6, MaterialIcons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  ScrollView,
  StyleProp,
  StyleSheet,
  TouchableOpacity,
  View,
  ViewStyle,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

/**
 * An exercise's PRs, a chart of how they've grown, and every workout it was logged in.
 * Opened with the exercise ID plus the name and metric to show before it has been logged.
 */
const ExerciseDetails = () => {
  const router = useRouter();
  const { exerciseId, name, metricType } = useLocalSearchParams<{
    exerciseId: string;
    name?: string;
    metricType?: ExerciseMetricType;
  }>();
  const uid = useUserStore((state) => state.user?.uid) ?? "";
  // The layout keeps an active workout on screen, so its workouts can't be opened from here.
  const hasActiveWorkout = useWorkoutStore((state) => !!state.activeWorkoutDraft);

  const statsQuery = useExerciseStats(uid, exerciseId);
  const historyQuery = useRecordHistory(uid, exerciseId);
  const workoutsQuery = useExerciseWorkoutsInfinite(uid, exerciseId);
  const updateRecords = useUpdateExerciseRecords(uid);
  const [isRemoveSheetOpen, setIsRemoveSheetOpen] = useState(false);
  const stats = statsQuery.data ?? null;
  const history = useMemo(() => historyQuery.data ?? [], [historyQuery.data]);
  const workouts = useMemo(() => workoutsQuery.data?.pages.flatMap((page) => page.items) ?? [], [workoutsQuery.data]);
  // Only the first page (the latest workouts), so the chart doesn't change as more load while scrolling.
  const volume = useMemo(
    () => getSessionVolumePoints(workoutsQuery.data?.pages[0]?.items ?? [], exerciseId, stats ?? {}),
    [workoutsQuery.data, exerciseId, stats],
  );

  const recordTypes = RECORD_ORDER.filter((type) => stats?.records[type]);
  const [selectedType, setSelectedType] = useState<RecordType | null>(null);
  const chartedType = selectedType && recordTypes.includes(selectedType) ? selectedType : recordTypes[0];
  const displayMetric = stats?.metricType ?? metricType;
  // Classes and other completion-only activities have nothing to measure, so they never set PRs.
  const canSetRecords = displayMetric !== "completion";

  const freshStartAt = stats?.freshStartAt;
  const firstWorkoutBeforeFreshStart = workouts.find((workout) => isBeforeFreshStart(workout, { freshStartAt }));

  const showSaveError = () =>
    Alert.alert("Unable to update your PRs", "Please check your connection and try again.");

  const confirmStartFresh = () =>
    Alert.alert(
      "Start fresh?",
      "Your PRs and charts for this exercise will start over from now. Your past workouts, streak and Mode Score won’t change, and you can undo this anytime.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Start Fresh",
          onPress: () => updateRecords.mutate({ action: "startFresh", exerciseId }, { onError: showSaveError }),
        },
      ],
    );

  const confirmUndoFreshStart = () =>
    Alert.alert("Undo fresh start?", "Your earlier workouts will count toward your PRs again.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Undo",
        onPress: () => updateRecords.mutate({ action: "undoFreshStart", exerciseId }, { onError: showSaveError }),
      },
    ]);

  const removeRecord = ({ sessionId, setId }: RecordSet) =>
    updateRecords.mutate(
      { action: "removeSet", exerciseId, sessionId, setId },
      { onSuccess: () => setIsRemoveSheetOpen(false), onError: showSaveError },
    );

  const menuOptions: DropdownMenuOption[] = [
    {
      text: "Remove a PR",
      onSelect: () => setIsRemoveSheetOpen(true),
      icon: <MaterialIcons name="remove-circle-outline" size={20} color={Colors.gray} />,
      disabled: !recordTypes.length || updateRecords.isPending,
    },
    {
      text: freshStartAt ? "Undo Fresh Start" : "Start Fresh",
      onSelect: freshStartAt ? confirmUndoFreshStart : confirmStartFresh,
      icon: <MaterialIcons name={freshStartAt ? "undo" : "refresh"} size={20} color={Colors.gray} />,
      disabled: updateRecords.isPending,
    },
  ];

  const renderRecordCard = (type: RecordType, style?: StyleProp<ViewStyle>) => {
    const record = stats!.records[type]!;
    return (
      <ExerciseRecordCard
        key={type}
        title={RECORD_LABELS[type].title}
        caption={RECORD_LABELS[type].caption}
        value={formatRecordValue(type, getRecordValue(type, record))}
        unit={type === "longestDuration" ? "" : getRecordUnit(type, record)}
        setSummary={formatRecordSet(record)}
        achievedAt={new Date(record.achievedAt.seconds * 1000)}
        color={RECORD_COLORS[recordTypes.indexOf(type) % RECORD_COLORS.length]}
        isSelected={type === chartedType}
        onPress={() => setSelectedType(type)}
        style={style}
      />
    );
  };

  // One or two records fill a row. More scroll sideways so the chart stays near the top.
  const renderRecords = () => (
    <View style={styles.section}>
      <ThemedText style={styles.sectionLabel}>PERSONAL RECORDS</ThemedText>
      {recordTypes.length <= 2 ? (
        <View style={styles.recordRow}>{recordTypes.map((type) => renderRecordCard(type))}</View>
      ) : (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.recordScroll}
          contentContainerStyle={styles.recordScrollContent}
          testID="record-scroll"
        >
          {recordTypes.map((type) => renderRecordCard(type, styles.scrollingRecordCard))}
        </ScrollView>
      )}
    </View>
  );

  const renderChart = () => {
    if (!chartedType || !stats) return null;
    const record = stats.records[chartedType]!;
    const unit = getRecordUnit(chartedType, record);
    const points = getRecordChartPoints(chartedType, record, history);
    const color = RECORD_COLORS[recordTypes.indexOf(chartedType) % RECORD_COLORS.length];
    const gain = formatRecordGain(chartedType, points, unit);
    const formatValue = (value: number, withUnit: boolean) =>
      `${formatRecordValue(chartedType, Math.round(value * 100) / 100)}${withUnit && unit ? ` ${unit}` : ""}`;

    return (
      <View style={styles.card}>
        <View style={styles.chartHeader}>
          <View style={styles.chartTitleContainer}>
            <ThemedText style={styles.chartTitle}>{RECORD_LABELS[chartedType].title} progress</ThemedText>
            <ThemedText style={styles.mutedText}>{RECORD_LABELS[chartedType].chartSubtitle}</ThemedText>
          </View>
          {gain && (
            <View style={styles.chartGainContainer}>
              <ThemedText style={[styles.chartGain, { color }]}>{gain}</ThemedText>
              <ThemedText style={styles.mutedText}>since {formatShortDate(points[0].date)}</ThemedText>
            </View>
          )}
        </View>
        {/* A new key clears the tapped PR when another record is charted. */}
        <RecordProgressChart key={chartedType} points={points} color={color} formatValue={formatValue} />
        {recordTypes.length > 1 && <ThemedText style={styles.chartHint}>Tap a record above to chart it</ThemedText>}
      </View>
    );
  };

  // Volume only adds up for weight × reps, and one workout makes no trend.
  const renderVolume = () => {
    if (displayMetric !== "weight_reps" || volume.points.length < 2) return null;
    return (
      <View style={styles.card}>
        <View style={styles.chartTitleContainer}>
          <ThemedText style={styles.chartTitle}>Volume</ThemedText>
          <ThemedText style={styles.mutedText}>
            Weight × reps in your last {volume.points.length} workouts
          </ThemedText>
        </View>
        <SessionVolumeChart points={volume.points} unit={volume.unit} color={Colors.accent.primary} />
        <ThemedText style={styles.chartHint}>Tap a bar to see its volume</ThemedText>
      </View>
    );
  };

  const renderEmptyState = () => (
    <View style={[styles.card, styles.emptyCard]}>
      <FontAwesome6 name="trophy" size={22} color={Colors.icon} />
      <ThemedText style={styles.emptyTitle}>No records yet</ThemedText>
      <ThemedText style={[styles.mutedText, styles.emptyText]}>
        Finish a workout with {stats?.name ?? name ?? "this exercise"} and your PRs and progress chart will show up
        here.
      </ThemedText>
    </View>
  );

  const renderHeader = () => (
    <View style={styles.headerContent}>
      <View style={styles.titleBlock}>
        <ThemedText style={styles.exerciseName}>{stats?.name ?? name ?? "Exercise"}</ThemedText>
        {displayMetric && (
          <View style={styles.metricPill}>
            <ThemedText style={styles.metricPillText}>{METRIC_TYPE_LABELS[displayMetric]}</ThemedText>
          </View>
        )}
        {freshStartAt && (
          <View style={styles.freshStartRow}>
            <ThemedText style={styles.mutedText}>
              Fresh start since {formatShortDate(new Date(freshStartAt.seconds * 1000))}
            </ThemedText>
            <TouchableOpacity
              onPress={confirmUndoFreshStart}
              disabled={updateRecords.isPending}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="Undo fresh start"
            >
              <ThemedText style={styles.undoText}>Undo</ThemedText>
            </TouchableOpacity>
          </View>
        )}
        <View style={styles.statsStrip}>
          <Stat value={`${stats?.totalSessions ?? 0}`} label="Sessions" />
          <View style={styles.statDivider} />
          {canSetRecords && (
            <>
              <Stat value={`${history.length}`} label="PRs set" color={Colors.accent.primary} />
              <View style={styles.statDivider} />
            </>
          )}
          <Stat
            value={stats ? formatNumericDate(new Date(stats.lastPerformedAt.seconds * 1000)) : "—"}
            label="Last trained"
          />
        </View>
      </View>

      {recordTypes.length ? (
        <>
          {renderRecords()}
          {renderChart()}
        </>
      ) : (
        canSetRecords && renderEmptyState()
      )}

      {renderVolume()}

      {workouts.length > 0 && (
        <View style={styles.pastHeader}>
          <ThemedText style={styles.sectionLabel}>PAST PERFORMANCES</ThemedText>
          <ThemedText style={styles.newestFirst}>NEWEST FIRST</ThemedText>
        </View>
      )}
    </View>
  );

  const renderWorkout = ({ item: workout }: { item: Workout }) => {
    const summary = summarizeSession(
      workout.exercises.filter((exercise) => getExerciseId(exercise) === exerciseId),
    );
    const [year, month, day] = (workout.workoutLocalDate ?? "").split("-").map(Number);
    const date = year ? formatShortDate(new Date(year, month - 1, day)) : "";
    const time = workout.workoutLocalDisplayTime ? ` · ${workout.workoutLocalDisplayTime}` : "";
    const item = (
      <ExercisePerformanceItem
        workoutName={workout.name || `${firstLetterToUpperCase(workout.workoutType ?? "")} Workout`.trim()}
        date={`${date}${time}`}
        summary={summary}
        recordTags={getSessionRecordTags(workout.sessionId, history)}
        onPress={
          hasActiveWorkout
            ? undefined
            : () => router.push(`/(workoutHistoryDetails)/${workout.sessionId}`)
        }
      />
    );
    if (workout.sessionId !== firstWorkoutBeforeFreshStart?.sessionId) return item;
    return (
      <View style={styles.section}>
        <ThemedText style={styles.chartHint}>Before your fresh start</ThemedText>
        {item}
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.iconContainer} onPress={() => router.back()} accessibilityLabel="Back">
          <FontAwesome6 name="arrow-left" size={14} color={Colors.gray} />
        </TouchableOpacity>
        <ThemedText style={styles.headerText}>EXERCISE</ThemedText>
        {recordTypes.length || freshStartAt ? (
          <DropdownMenu
            options={menuOptions}
            menuTriggerStyle={styles.iconContainer}
            renderTriggerItem={
              <MaterialIcons name="more-horiz" size={22} color={Colors.icon} accessibilityLabel="Exercise options" />
            }
          />
        ) : (
          <View style={styles.headerSpacer} />
        )}
      </View>

      {statsQuery.isLoading ? (
        <View style={styles.centerState}>
          <ActivityIndicator />
        </View>
      ) : statsQuery.error ? (
        <View style={styles.centerState}>
          <ThemedText style={styles.mutedText}>Something went wrong loading this exercise.</ThemedText>
        </View>
      ) : (
        <FlatList
          data={workouts}
          keyExtractor={(workout) => workout.sessionId}
          renderItem={renderWorkout}
          ListHeaderComponent={renderHeader()}
          ItemSeparatorComponent={() => <View style={styles.itemSeparator} />}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          onEndReachedThreshold={0.5}
          onEndReached={() => {
            if (workoutsQuery.hasNextPage && !workoutsQuery.isFetchingNextPage) void workoutsQuery.fetchNextPage();
          }}
          ListFooterComponent={
            workoutsQuery.isFetching ? <ActivityIndicator style={styles.footerSpinner} /> : null
          }
        />
      )}

      {isRemoveSheetOpen && stats && (
        <RemoveRecordSheet
          uid={uid}
          stats={stats}
          isSaving={updateRecords.isPending}
          onConfirm={removeRecord}
          onClose={() => setIsRemoveSheetOpen(false)}
        />
      )}
    </SafeAreaView>
  );
};

const Stat = ({ value, label, color }: { value: string; label: string; color?: string }) => (
  <View style={styles.stat}>
    <ThemedText
      style={[styles.statValue, color ? { color } : null]}
      numberOfLines={1}
      adjustsFontSizeToFit
      minimumFontScale={0.7}
    >
      {value}
    </ThemedText>
    <ThemedText style={styles.statLabel} numberOfLines={1}>
      {label}
    </ThemedText>
  </View>
);

export default ExerciseDetails;

const styles = StyleSheet.create({
  container: {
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
  listContent: {
    paddingHorizontal: 18,
    paddingBottom: 40,
  },
  headerContent: {
    paddingTop: 20,
    paddingBottom: 12,
    gap: 26,
  },
  titleBlock: {
    gap: 12,
    alignItems: "flex-start",
  },
  exerciseName: {
    fontSize: 30,
    lineHeight: 36,
    letterSpacing: -0.5,
    fontFamily: Typography.family.primary.bold,
  },
  metricPill: {
    backgroundColor: "rgba(198,163,74,0.12)",
    borderColor: "rgba(198,163,74,0.35)",
    borderWidth: 1,
    borderRadius: 999,
    paddingVertical: 4,
    paddingHorizontal: 10,
  },
  metricPillText: {
    fontSize: 12,
    lineHeight: 16,
    color: Colors.accent.primary,
    fontFamily: Typography.family.primary.semibold,
  },
  freshStartRow: {
    alignSelf: "stretch",
    flexDirection: "row",
    justifyContent: "space-between",
  },
  undoText: {
    fontSize: 12,
    color: Colors.accent.primary,
    fontFamily: Typography.family.primary.semibold,
  },
  statsStrip: {
    alignSelf: "stretch",
    flexDirection: "row",
    backgroundColor: Colors.background.secondary,
    borderColor: Colors.cardBorder,
    borderWidth: 1,
    borderRadius: 16,
  },
  stat: {
    flex: 1,
    minWidth: 0,
    gap: 4,
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  statValue: {
    fontSize: 20,
    lineHeight: 24,
    fontFamily: Typography.family.primary.bold,
  },
  statLabel: {
    fontSize: 12,
    color: Colors.text.secondary,
  },
  statDivider: {
    width: 1,
    marginVertical: 12,
    backgroundColor: Colors.cardBorder,
  },
  section: {
    gap: 12,
  },
  sectionLabel: {
    fontSize: 10,
    letterSpacing: 3,
    color: Colors.text.secondary,
    fontFamily: Typography.family.secondary.regular,
  },
  recordRow: {
    flexDirection: "row",
    gap: 12,
  },
  // Bleeds to the screen edges so cards scroll out of view instead of being clipped by the padding.
  recordScroll: {
    marginHorizontal: -18,
  },
  recordScrollContent: {
    paddingHorizontal: 18,
    gap: 12,
  },
  // Narrower than half the screen so the next card peeks in, showing there is more to scroll.
  scrollingRecordCard: {
    flex: 0,
    width: 160,
  },
  card: {
    backgroundColor: Colors.background.secondary,
    borderColor: Colors.cardBorder,
    borderWidth: 1,
    borderRadius: 20,
    paddingTop: 18,
    paddingHorizontal: 16,
    paddingBottom: 14,
    gap: 14,
  },
  chartHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 12,
  },
  chartTitleContainer: {
    flexShrink: 1,
    gap: 4,
  },
  chartTitle: {
    fontSize: 16,
    fontFamily: Typography.family.primary.semibold,
  },
  chartGainContainer: {
    alignItems: "flex-end",
    gap: 2,
  },
  chartGain: {
    fontSize: 20,
    lineHeight: 24,
    fontFamily: Typography.family.primary.bold,
  },
  chartHint: {
    fontSize: 12,
    color: Colors.text.secondary,
    textAlign: "center",
  },
  mutedText: {
    fontSize: 12,
    color: Colors.text.secondary,
  },
  emptyCard: {
    alignItems: "center",
    paddingVertical: 32,
    gap: 10,
  },
  emptyTitle: {
    fontSize: 16,
    fontFamily: Typography.family.primary.semibold,
  },
  emptyText: {
    textAlign: "center",
    lineHeight: 18,
  },
  pastHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "baseline",
  },
  newestFirst: {
    fontSize: 10,
    letterSpacing: 1,
    color: Colors.text.secondary,
    fontFamily: Typography.family.secondary.regular,
  },
  itemSeparator: {
    height: 12,
  },
  footerSpinner: {
    paddingTop: 16,
  },
  centerState: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 24,
  },
});
