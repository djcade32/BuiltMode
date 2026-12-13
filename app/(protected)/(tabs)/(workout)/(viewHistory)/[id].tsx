import { ThemedText } from "@/components/themed-text";
import Input from "@/components/ui/Input";
import WorkoutHistoryCard from "@/components/workout/workoutHistory/WorkoutHistoryCard";
import WorkoutHistoryMonthJumpModal from "@/components/workout/workoutHistory/WorkoutHistoryMonthJumpModal";
import WorkoutHistorySectionHeader from "@/components/workout/workoutHistory/WorkoutHistorySectionHeader";
import { Border, Colors, Typography } from "@/constants/theme";
import { Workout } from "@/functions/src/types/workout";
import { useUserWorkoutsInfinite } from "@/hooks/workouts/useUserWorkoutsInfinite";
import { useWorkoutHistoryMonthJump } from "@/hooks/workouts/useWorkoutHistoryMonthJump";
import { formatWorkoutHistoryMonth, getWorkoutHistoryMonth } from "@/lib/utils/workoutHistoryMonths";
import { firstLetterToUpperCase } from "@/lib/utils/string";
import { FontAwesome6, MaterialIcons } from "@expo/vector-icons";
import { RelativePathString, useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Alert, Keyboard, KeyboardAvoidingView, Platform, SectionList, StyleSheet, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

type WorkoutHistorySection = {
  monthId: string;
  title: string;
  data: Workout[];
};

const ViewHistory = () => {
  const { id } = useLocalSearchParams<{ id: string }>();
  return id ? <WorkoutHistory key={id} id={id} /> : null;
};

const WorkoutHistory = ({ id }: { id: string }) => {
  const router = useRouter();
  const { returnTo } = useLocalSearchParams<{ returnTo?: RelativePathString }>();

  const [query, setQuery] = useState("");
  const [isMonthJumpModalVisible, setIsMonthJumpModalVisible] = useState(false);

  const sectionListRef = useRef<SectionList<Workout, WorkoutHistorySection>>(null);

  const history = useUserWorkoutsInfinite(id, 20);
  const { data, error, isLoading, fetchNextPage, hasNextPage, isFetchingNextPage } = history;
  const monthJump = useWorkoutHistoryMonthJump(id, isMonthJumpModalVisible, history);
  const [pendingMonth, setPendingMonth] = useState<string | null>(null);
  const scrollTarget = useRef<{ sectionIndex: number; attempts: number } | null>(null);
  const scrollRetry = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancelScroll = useCallback(() => {
    scrollTarget.current = null;
    if (scrollRetry.current) clearTimeout(scrollRetry.current);
  }, []);
  useEffect(() => cancelScroll, [cancelScroll]);

  const workouts = useMemo(() => {
    return data?.pages.flatMap((page) => page.items) ?? [];
  }, [data]);

  const filteredWorkouts = useMemo(() => {
    const normalized = query.trim().toLowerCase();

    if (!normalized) return workouts;

    return workouts.filter((workout) => {
      const workoutName = workout.name || `${firstLetterToUpperCase(workout.workoutType ?? "")} Workout`;

      return workoutName.toLowerCase().includes(normalized);
    });
  }, [workouts, query]);

  const sections = useMemo<WorkoutHistorySection[]>(() => {
    const grouped = filteredWorkouts.reduce<Record<string, Workout[]>>((acc, workout) => {
      const key = getWorkoutHistoryMonth(workout.completedAt);

      if (!acc[key]) {
        acc[key] = [];
      }

      acc[key].push(workout);
      return acc;
    }, {});

    return Object.entries(grouped).map(([monthId, data]) => ({
      monthId,
      title: formatWorkoutHistoryMonth(monthId),
      data,
    }));
  }, [filteredWorkouts]);

  const handleOpenMonthJumpModal = () => {
    Keyboard.dismiss();
    cancelScroll();
    setPendingMonth(null);
    setIsMonthJumpModalVisible(true);
  };

  const scrollToTarget = useCallback(() => {
    if (!scrollTarget.current) return;
    sectionListRef.current?.scrollToLocation({ sectionIndex: scrollTarget.current.sectionIndex,
      itemIndex: 0, animated: false, viewOffset: 0 });
  }, []);

  useEffect(() => {
    if (!pendingMonth || query) return;
    const sectionIndex = sections.findIndex((section) => section.monthId === pendingMonth);
    if (sectionIndex < 0) return;
    cancelScroll();
    scrollTarget.current = { sectionIndex, attempts: 0 };
    scrollRetry.current = setTimeout(() => {
      scrollToTarget();
      setPendingMonth(null);
    }, 100);
  }, [pendingMonth, sections, query, scrollToTarget, cancelScroll]);

  const handleScrollFailure = ({ index, averageItemLength }: { index: number; averageItemLength: number }) => {
    const target = scrollTarget.current;
    if (!target) return;
    if (++target.attempts > 15) {
      cancelScroll();
      Alert.alert("Unable to jump", "The workouts are loaded. Please try jumping to the month again.");
      return;
    }
    // SectionList can't jump to unmeasured cards. Move near the target, let it
    // render, then retry the exact section location using the measured layout.
    sectionListRef.current?.getScrollResponder()?.scrollTo({ y: Math.max(0, averageItemLength * index), animated: false });
    scrollRetry.current = setTimeout(scrollToTarget, 150);
  };

  const closeMonthJump = () => {
    monthJump.cancel();
    setIsMonthJumpModalVisible(false);
  };

  const handleJumpToMonth = async (month: string) => {
    if (await monthJump.jumpToMonth(month)) {
      setQuery("");
      setIsMonthJumpModalVisible(false);
      setPendingMonth(month);
    }
  };

  const handleBack = () => {
    if (returnTo) {
      router.replace(returnTo);
      return;
    }

    router.back();
  };

  if (!id) return null;

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: Colors.background.primary }}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
    >
      <SafeAreaView edges={["top"]} style={{ flex: 1 }}>
        {/* HEADER */}
        <View style={styles.header}>
          <TouchableOpacity
            style={styles.iconContainer}
            onPress={handleBack}
            accessibilityRole="button"
            accessibilityLabel="Go back"
            hitSlop={8}
          >
            <FontAwesome6 name="arrow-left" size={14} color={Colors.gray} />
          </TouchableOpacity>
          <View style={{ justifyContent: "center", alignItems: "center", gap: 2 }}>
            <ThemedText style={styles.headerText}>WORKOUT HISTORY</ThemedText>
          </View>
        </View>
        <View style={styles.container}>
          <View style={styles.controlsContainer}>
            <Input
              placeholder="Search workouts"
              placeholderTextColor={Colors.icon}
              value={query}
              onChangeText={setQuery}
              containerStyle={{ marginBottom: 16, borderColor: Colors.inputBorder }}
              preIcon={{
                familyIcon: MaterialIcons,
                name: "search",
              }}
            />

            <TouchableOpacity onPress={handleOpenMonthJumpModal} style={styles.jumpToDateButton}>
              <MaterialIcons name="calendar-today" size={14} color={Colors.icon} />
              <ThemedText style={styles.datePickerText}>Jump to Month</ThemedText>
            </TouchableOpacity>
          </View>

          {isLoading ? (
            <View style={styles.centerState}>
              <ActivityIndicator />
            </View>
          ) : error && !workouts.length ? (
            <View style={styles.messageContainer}>
              <ThemedText>Something went wrong loading workouts.</ThemedText>
            </View>
          ) : (
            <SectionList
              ref={sectionListRef}
              sections={sections}
              keyExtractor={(item) => item.sessionId}
              contentContainerStyle={styles.listContent}
              stickySectionHeadersEnabled={false}
              showsVerticalScrollIndicator={false}
              onScrollToIndexFailed={handleScrollFailure}
              onScrollBeginDrag={() => { cancelScroll(); setPendingMonth(null); }}
              onEndReachedThreshold={0.5}
              onEndReached={() => {
                if (hasNextPage && !isFetchingNextPage && !isMonthJumpModalVisible) {
                  fetchNextPage();
                }
              }}
              renderSectionHeader={({ section }) => <WorkoutHistorySectionHeader title={section.title} />}
              renderItem={({ item }) => (
                <WorkoutHistoryCard
                  workout={item}
                  onPress={(workout) => {
                    router.push(`/(workoutHistoryDetails)/${workout.sessionId}`);
                  }}
                />
              )}
              SectionSeparatorComponent={() => <View style={styles.sectionSeparator} />}
              ItemSeparatorComponent={() => <View style={styles.itemSeparator} />}
              ListFooterComponent={
                isFetchingNextPage ? (
                  <View style={styles.footerLoader}>
                    <ActivityIndicator />
                  </View>
                ) : error ? (
                  <TouchableOpacity accessibilityRole="button" onPress={() => fetchNextPage()} style={styles.footerLoader}>
                    <ThemedText>Unable to load more workouts. Tap to retry.</ThemedText>
                  </TouchableOpacity>
                ) : null
              }
              ListEmptyComponent={
                <View style={styles.messageContainer}>
                  <ThemedText>No workouts found.</ThemedText>
                </View>
              }
            />
          )}

          {isMonthJumpModalVisible && (
            <WorkoutHistoryMonthJumpModal
              months={monthJump.monthsQuery.isError ? [] : monthJump.monthsQuery.data ?? []}
              isLoading={monthJump.monthsQuery.isPending}
              error={monthJump.monthsQuery.isError ? "Unable to load workout months." : monthJump.jumpError}
              isJumping={monthJump.isJumping}
              pagesLoaded={monthJump.pagesLoaded}
              onRetry={() => void monthJump.monthsQuery.refetch()}
              onClose={closeMonthJump}
              onSelectMonth={handleJumpToMonth}
            />
          )}
        </View>
      </SafeAreaView>
    </KeyboardAvoidingView>
  );
};

export default ViewHistory;

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: 24,
    backgroundColor: Colors.background.primary,
    flex: 1,
  },
  header: {
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 24,
    borderBottomWidth: 1,
    borderBottomColor: "#15181c49",
    height: 65,
  },
  headerText: {
    fontSize: 16,
    lineHeight: 24,
    letterSpacing: 0.4,
    fontFamily: Typography.family.primary.semibold,
  },
  iconContainer: {
    position: "absolute",
    left: 24,
    backgroundColor: Colors.background.secondary,
    width: 40,
    height: 40,
    borderRadius: Border.radius.md,
    justifyContent: "center",
    alignItems: "center",
    borderColor: Colors.cardBorder,
    borderWidth: 1,
  },
  controlsContainer: {
    marginTop: 24,
    gap: 8,
    paddingBottom: 8,
  },
  centerState: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  messageContainer: {
    paddingTop: 24,
  },
  headerContainer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  headerTitle: {
    fontSize: 20,
    fontFamily: Typography.family.primary.bold,
  },
  datePickerText: {
    fontSize: 14,
    fontFamily: Typography.family.primary.semibold,
    color: Colors.icon,
  },
  jumpToDateButton: {
    flexDirection: "row",
    gap: 5,
    alignItems: "center",
    justifyContent: "flex-end",
  },
  listContent: {
    paddingTop: 16,
    paddingBottom: 24,
  },
  sectionSeparator: {
    height: 20,
  },
  itemSeparator: {
    height: 12,
  },
  footerLoader: {
    paddingVertical: 16,
  },
});
