import MilestoneAnnouncement from "@/components/home/MilestoneAnnouncement";
import { Image, RefreshControl, ScrollView, StyleSheet, View } from "react-native";

import ModeScoreWidget from "@/components/home/ModeScoreWidget";
import NotificationsButton from "@/components/home/NotificationsButton";
import PerformanceSnapshotWidget from "@/components/home/PerformanceSnapshotWidget";
import RecentFriendActivityWidget from "@/components/home/RecentFriendActivityWidget";
import TodaysTemplateCard from "@/components/home/TodaysTemplateCard";
import TrainingTargetWidget from "@/components/home/TrainingTargetWidget";
import WorkoutActivityWidget from "@/components/home/WorkoutActivityWidget";
import YearRecapCard from "@/components/home/YearRecapCard";
import { useQueryClient } from "@tanstack/react-query";
import { ThemedText } from "@/components/themed-text";
import DeloadWeekBadge from "@/components/ui/DeloadWeekBadge";
import ThemedButton from "@/components/ui/ThemedButton";
import { Border, Colors, Typography } from "@/constants/theme";
import { useQuery } from "@/hooks/useQuery";
import { useFirstVisitTour } from "@/hooks/tours/useFirstVisitTour";
import { useTourScrollOffset } from "@/hooks/tours/useTourScrollOffset";
import { getHomeSteps, HOME_TOUR_TARGETS } from "@/lib/tours/homeTours";
import { TOUR_IDS } from "@/lib/tours/tourConfig";
import { TourTarget } from "@wrack/react-native-tour-guide";
import { useCurrentWeekAggregate } from "@/hooks/user/useCurrentWeekAggregate";
import { fetchUserStats } from "@/services/user-service";
import { useUserStore } from "@/stores/user-store";
import { useWorkoutStore } from "@/stores/workout-store";
import { FontAwesome5 } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useCallback, useMemo, useRef, useState } from "react";
import { SafeAreaView } from "react-native-safe-area-context";

export default function HomeScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { setInitialWorkout } = useWorkoutStore();
  const { user } = useUserStore();

  const [refreshing, setRefreshing] = useState(false);

  const uid = user?.uid;

  const {
    data: currentWeek,
    isLoading: isCurrentWeekLoading,
    refetch: refetchCurrentWeek,
  } = useCurrentWeekAggregate();

  const { data, refetch } = useQuery({
    queryKey: ["user-stats", uid],
    queryFn: fetchUserStats,
    params: { uid: uid ?? "" },
    enabled: !!uid,
  });

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    Promise.allSettled([
      refetch(), refetchCurrentWeek(),
      queryClient.refetchQueries({ queryKey: ["milestones", uid], type: "active" }),
      queryClient.refetchQueries({ queryKey: ["workout-activity", uid], type: "active" }),
      queryClient.refetchQueries({ queryKey: ["templates", uid, "scheduled"], type: "active" }),
    ]).finally(() => setRefreshing(false));
  }, [refetch, refetchCurrentWeek, queryClient, uid]);

  const scrollRef = useRef<ScrollView>(null);
  const { trackScrollOffset, getCurrentScrollOffset } = useTourScrollOffset();
  const isPracticeWeek = Boolean(user?.isPracticeWeek);
  const tourSteps = useMemo(() => getHomeSteps(isPracticeWeek), [isPracticeWeek]);

  // Called before the early return below, because hooks must run on every render.
  useFirstVisitTour(TOUR_IDS.homeIntro, tourSteps, {
    enabled: Boolean(user),
    scrollRef,
    getCurrentScrollOffset,
  });

  if (!user) return null;
  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      {/* HEADER */}
      <View style={styles.header}>
        <Image source={require("@/assets/images/full_logo.png")} style={styles.logo} />
        <NotificationsButton uid={user.uid} />
      </View>
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={{ paddingBottom: 15 }}
        showsVerticalScrollIndicator={false}
        onScroll={(event) => trackScrollOffset(event.nativeEvent.contentOffset.y)}
        scrollEventThrottle={16}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            colors={[Colors.accent.primary]}
            tintColor={Colors.accent.primary}
          />
        }
      >
        {/* WEEK STREAK HEADER */}
        <TourTarget id={HOME_TOUR_TARGETS.weekStreak} style={styles.weekStreakTourTarget}>
          <View style={styles.weekStreakHeaderSection}>
            {user.isPracticeWeek ? (
              <>
                <ThemedText
                  style={{
                    fontFamily: Typography.family.primary.regular,
                    fontSize: 12,
                    lineHeight: 16,
                    letterSpacing: 3.6,
                    color: Colors.icon,
                  }}
                >
                  OFFICIAL START
                </ThemedText>
                <ThemedText
                  style={{
                    color: Colors.accent.primary,
                    fontFamily: Typography.family.primary.bold,
                    fontSize: 24,
                    lineHeight: 32,
                    letterSpacing: 0.6,
                    marginTop: 8,
                  }}
                >
                  4:00 AM
                </ThemedText>
                <ThemedText
                  style={{
                    fontFamily: Typography.family.tertiary.regular,
                    fontSize: 56,
                    lineHeight: 56,
                    letterSpacing: -1.4,
                    marginTop: 16,
                  }}
                >
                  MONDAY
                </ThemedText>
                <ThemedText
                  style={{
                    color: Colors.gray,
                    fontFamily: Typography.family.primary.medium,
                    fontSize: 14,
                    lineHeight: 22.8,
                    marginTop: 24,
                  }}
                >
                  Your first official week begins soon.
                </ThemedText>
                <ThemedText
                  style={{
                    color: Colors.icon,
                    fontSize: 12,
                    lineHeight: 19.5,
                    marginTop: 16,
                  }}
                >
                  Prepare now. Build consistency early.
                </ThemedText>
              </>
            ) : (
              <>
                <ThemedText style={styles.weekStreakNumber}>{data ? data.currentWeekStreak : 0}</ThemedText>
                <View style={{ marginTop: 24, alignItems: "center", gap: 8 }}>
                  <ThemedText style={styles.weekStreakText}>WEEK STREAK</ThemedText>
                  <ThemedText style={styles.subtext}>Consecutive Weeks Meeting Target</ThemedText>
                </View>
                <ThemedText
                  style={[
                    styles.subtext,
                    {
                      letterSpacing: 0.3,
                      fontFamily: Typography.family.primary.medium,
                      color: Colors.gray,
                      marginTop: 24,
                    },
                  ]}
                >
                  Build Daily.
                  <ThemedText
                    style={[styles.subtext, { letterSpacing: 0, fontFamily: Typography.family.primary.medium }]}
                  >
                    Become Relentless.
                  </ThemedText>
                </ThemedText>
              </>
            )}
          </View>
        </TourTarget>

        {/* WIDGETS */}
        <View style={styles.widgetsContainer}>
          <YearRecapCard />
          <MilestoneAnnouncement />
          {currentWeek?.isDeloadWeek && (
            <View style={styles.deloadReminder}>
              <DeloadWeekBadge />
              <ThemedText style={styles.deloadReminderText}>
                Take time to recover. Your streak is protected this week.
              </ThemedText>
            </View>
          )}
          <TourTarget id={HOME_TOUR_TARGETS.trainingTarget} style={styles.widgetTourTarget}>
            <TrainingTargetWidget isRefreshing={refreshing} />
          </TourTarget>
          {user.isPracticeWeek ? null : (
            <TourTarget id={HOME_TOUR_TARGETS.modeScore} style={styles.widgetTourTarget}>
              <ModeScoreWidget />
            </TourTarget>
          )}
          {/* Home asks the user to recover during a deload week, so it does not offer a workout. */}
          {!isCurrentWeekLoading && !currentWeek?.isDeloadWeek && <TodaysTemplateCard />}
          <TourTarget id={HOME_TOUR_TARGETS.logWorkout} style={styles.buttonTourTarget}>
            <ThemedButton
              title="LOG WORKOUT"
              fontSize={Typography.size.sm}
              onPress={() => {
                setInitialWorkout(null);
                router.push("/(protected)/(tabs)/(workout)/log");
              }}
            />
          </TourTarget>
          <PerformanceSnapshotWidget isRefreshing={refreshing} />
          <TourTarget id={HOME_TOUR_TARGETS.workoutActivity} style={styles.activityTourTarget}>
            <WorkoutActivityWidget />
          </TourTarget>
          <TourTarget id={HOME_TOUR_TARGETS.friendActivity} style={styles.widgetTourTarget}>
            <RecentFriendActivityWidget isRefreshing={refreshing} />
          </TourTarget>
          {!user.isPracticeWeek ? null : (
            <View style={styles.infoContainer}>
              <View style={styles.iconContainer}>
                <FontAwesome5 name="info-circle" size={14} color={Colors.accent.secondary} />
              </View>
              <View style={{ flex: 1 }}>
                <ThemedText
                  style={{
                    fontFamily: Typography.family.primary.bold,
                    fontSize: 14,
                    lineHeight: 20,
                    marginBottom: 8,
                  }}
                >
                  Why doesn&apos;t my score start yet?
                </ThemedText>
                <ThemedText style={{ fontSize: 12, lineHeight: 19.5, color: Colors.icon }}>
                  To keep weekly tracking fair, all users begin on a full training week. Use this time to explore
                  and set up your routines.
                </ThemedText>
              </View>
            </View>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  deloadReminder: {
    padding: 16,
    gap: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#4A6C8C52",
    backgroundColor: Colors.background.secondary,
  },
  deloadReminderText: {
    fontSize: 13,
    lineHeight: 20,
    color: Colors.gray,
  },
  container: {
    backgroundColor: Colors.background.primary,
    flex: 1,
  },
  header: {
    paddingHorizontal: 24,
    borderBottomWidth: 1,
    borderBottomColor: "#15181c49",
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    height: 65,
  },
  weekStreakNumber: {
    fontFamily: Typography.family.tertiary.regular,
    fontSize: 120,
    letterSpacing: -3,
    lineHeight: 120,
  },
  weekStreakText: {
    fontSize: 14,
    fontFamily: Typography.family.primary.bold,
    letterSpacing: 3.5,
    lineHeight: 20,
  },
  subtext: {
    fontSize: 12,
    lineHeight: 16,
    color: Colors.icon,
  },
  // Border radius here shapes the tour spotlight to match the wrapped widget or button.
  // The header's top margin lives on its tour wrapper so the spotlight skips the empty space above.
  weekStreakTourTarget: {
    marginTop: 45,
    borderRadius: 12,
  },
  widgetTourTarget: {
    borderRadius: 12,
  },
  activityTourTarget: {
    borderRadius: Border.radius.lg,
  },
  buttonTourTarget: {
    borderRadius: Border.radius.md,
  },

  weekStreakHeaderSection: {
    justifyContent: "center",
    alignItems: "center",
  },
  widgetsContainer: {
    paddingHorizontal: 24,
    paddingTop: 45,
    gap: 32,
  },

  infoContainer: {
    backgroundColor: Colors.background.secondary,
    borderColor: Colors.cardBorder,
    borderWidth: 1,
    borderRadius: 12,
    padding: 20,
    // shadowColor: "#000",
    // shadowOffset: { width: 0, height: 4 },
    // shadowOpacity: 0.65,
    // shadowRadius: 6,
    // elevation: 6,
    flexDirection: "row",
    gap: 12,
  },
  iconContainer: {
    backgroundColor: Colors.input,
    width: 40,
    height: 40,
    borderRadius: Border.radius.md,
    justifyContent: "center",
    alignItems: "center",
  },
  logo: {
    height: 20,
    width: 120,
    resizeMode: "contain",
  },
});
