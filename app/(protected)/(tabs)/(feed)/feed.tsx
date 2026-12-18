import CrewFeedChips from "@/components/crews/CrewFeedChips";
import MilestoneFeedItem from "@/components/feed/feedItems/MilestoneFeedItem";
import WorkoutCompleteFeedItem from "@/components/feed/feedItems/WorkoutCompleteFeedItem";
import { ThemedText } from "@/components/themed-text";
import { Border, Colors, Typography } from "@/constants/theme";
import { useMyCrews } from "@/hooks/crews/useMyCrews";
import { useRefreshFeedWhenStale } from "@/hooks/social/useRefreshFeedWhenStale";
import { useUserFeedInfinite } from "@/hooks/social/useUserFeedInfinite";
import { useFirstVisitTour } from "@/hooks/tours/useFirstVisitTour";
import { feedIntroSteps, SOCIAL_TOUR_TARGETS } from "@/lib/tours/socialTours";
import { TOUR_IDS } from "@/lib/tours/tourConfig";
import { usePublicProfiles } from "@/hooks/user/usePublicProfile";
import { subscribeToPendingFriendRequestCount } from "@/services/social-service";
import { useCrewFeedStore } from "@/stores/crew-feed-store";
import { useUserStore } from "@/stores/user-store";
import { FeedItem } from "@builtmode/shared";
import { FontAwesome5 } from "@expo/vector-icons";
import { TourTarget } from "@wrack/react-native-tour-guide";
import { useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  FlatList,
  Image,
  NativeScrollEvent,
  NativeSyntheticEvent,
  PanResponder,
  StyleSheet,
  TouchableOpacity,
  View,
} from "react-native";
import LinearGradient from "react-native-linear-gradient";
import { SafeAreaView } from "react-native-safe-area-context";

const FeedFilterOptions = ["ALL", "WORKOUTS", "MILESTONES"];

// The screen background (Colors.background.primary) at zero opacity, where the chips fade ends.
const CHIPS_FADE_END = "rgba(15, 17, 19, 0)";
const PULL_DISTANCE_TO_REFRESH = 85;
const MAX_PULL_DISTANCE = 120;
const REFRESH_HOLD_DISTANCE = 58;

function EmptyFeedState({ onFindFriends, onLogWorkout }: { onFindFriends: () => void; onLogWorkout: () => void }) {
  return (
    <View style={styles.emptyStateContainer}>
      <View style={styles.emptyIllustration}>
        <View style={[styles.feedPreviewCard, styles.feedPreviewCardLeft]}>
          <View style={styles.previewAvatar}>
            <FontAwesome5 name="user" size={10} color={Colors.gray} />
          </View>

          <View style={styles.previewIconRow}>
            <FontAwesome5 name="dumbbell" size={24} color={Colors.icon} />
            <View style={styles.previewCheck}>
              <FontAwesome5 name="check" size={9} color={Colors.accent.primary} />
            </View>
          </View>

          <View style={styles.previewLine} />
          <View style={[styles.previewLine, styles.previewLineShort]} />
        </View>

        <View style={[styles.feedPreviewCard, styles.feedPreviewCardRight]}>
          <View style={styles.previewAvatar}>
            <FontAwesome5 name="user" size={10} color={Colors.gray} />
          </View>

          <View style={[styles.previewIconRow, { paddingLeft: 35 }]}>
            <FontAwesome5 name="mountain" size={25} color={Colors.accent.primary} />
          </View>

          <View style={styles.previewLine} />
          <View style={[styles.previewLine, styles.previewLineShort]} />
        </View>

        <View style={styles.emptyCenterBadge}>
          <FontAwesome5 name="user-friends" size={26} color={Colors.accent.primary} />
        </View>

        <View style={[styles.emptyDot, styles.emptyDotOne]} />
        <View style={[styles.emptyDot, styles.emptyDotTwo]} />
        <View style={[styles.emptyDot, styles.emptyDotThree]} />
      </View>

      <ThemedText style={styles.emptyHeadline}>Your feed is quiet</ThemedText>

      <ThemedText style={styles.emptyBody}>
        Add friends to see completed workouts, milestones, and weekly progress show up here.
      </ThemedText>

      <TouchableOpacity activeOpacity={0.85} style={styles.primaryEmptyButton} onPress={onFindFriends}>
        <ThemedText style={styles.primaryEmptyButtonText}>Find Friends</ThemedText>
      </TouchableOpacity>

      <TouchableOpacity activeOpacity={0.85} style={styles.secondaryEmptyButton} onPress={onLogWorkout}>
        <ThemedText style={styles.secondaryEmptyButtonText}>Log a Workout</ThemedText>
      </TouchableOpacity>

      <View style={styles.emptyPrivacyRow}>
        <FontAwesome5 name="lock" size={13} color={Colors.gray} />
        <ThemedText style={styles.emptyPrivacyText}>Friends-only activity. No noise.</ThemedText>
      </View>
    </View>
  );
}

export default function Feed() {
  const router = useRouter();
  const { user } = useUserStore();

  const uid = user?.uid ?? "";

  const [requestCount, setRequestCount] = useState({ uid: "", count: 0 });
  const pendingCount = uid && requestCount.uid === uid ? requestCount.count : 0;

  useEffect(() => {
    if (!uid) return;
    let active = true;
    const unsubscribe = subscribeToPendingFriendRequestCount(uid, (count) => {
      if (active) setRequestCount({ uid, count });
    }, (error) => {
      if (!active) return;
      setRequestCount({ uid, count: 0 });
      console.warn("Unable to load pending friend request count:", error);
    });
    return () => { active = false; unsubscribe(); };
  }, [uid]);

  const [feedFilter, setFeedFilter] = useState(FeedFilterOptions[0]);

  // A crew chip limits the feed to that crew's members. If the user has since left the
  // crew, it isn't in their list any more and the feed falls back to everyone.
  const { data: crews } = useMyCrews();
  const selectedCrewId = useCrewFeedStore((state) => state.selectedCrewId);
  const selectCrew = useCrewFeedStore((state) => state.selectCrew);
  const activeCrew = crews?.find((crew) => crew.crewId === selectedCrewId) ?? null;
  const [isPullRefreshing, setIsPullRefreshing] = useState(false);

  // The crew chips sit on top of the list. They slide up as you scroll down and come back as
  // soon as you scroll up, so you can switch crews from anywhere in the feed.
  const hasCrews = !!crews && crews.length > 0;
  const [measuredChipsHeight, setMeasuredChipsHeight] = useState(0);
  const chipsHeight = hasCrews ? measuredChipsHeight : 0;
  const listRef = useRef<FlatList<FeedItem>>(null);
  const [scrollY] = useState(() => new Animated.Value(0));
  // diffClamp follows the scroll direction rather than the position: it moves by each scroll
  // change but stays between 0 and the chips' height.
  const chipsTranslateY = useMemo(
    () => Animated.multiply(Animated.diffClamp(scrollY, 0, Math.max(chipsHeight, 1)), -1),
    [scrollY, chipsHeight],
  );

  const pullDistance = useRef(new Animated.Value(0)).current;
  const pullDistanceRef = useRef(0);
  const listScrollYRef = useRef(0);

  const {
    data,
    error,
    isLoading,
    refetch,
    hasNextPage,
    fetchNextPage,
    isFetchingNextPage,
    dataUpdatedAt,
    isFetching,
  } = useUserFeedInfinite(uid, 15, activeCrew?.memberUids);

  useRefreshFeedWhenStale({ dataUpdatedAt, isFetching, refetch });

  // A different crew is a different feed, so start it from the newest post with the chips showing.
  // This also covers the View Crew Feed button, which picks the crew from another screen.
  useEffect(() => {
    listRef.current?.scrollToOffset({ offset: 0, animated: false });
    scrollY.setValue(0);
  }, [activeCrew?.crewId, scrollY]);

  useFirstVisitTour(TOUR_IDS.feedIntro, feedIntroSteps, { enabled: !isLoading });

  const feedItems = useMemo(() => {
    return data?.pages.flatMap((page) => page.items) ?? [];
  }, [data]);

  const feedActorUids = useMemo(() => {
    return Array.from(new Set(feedItems.map((item) => item.actorUid).filter(Boolean)));
  }, [feedItems]);

  usePublicProfiles(feedActorUids);

  const renderFeedItem = (item: FeedItem) => {
    switch (item.type) {
      case "workout_completed":
        return <WorkoutCompleteFeedItem feedItem={item} />;

      case "mode_score_milestone":
      case "activity_days_milestone":
      case "week_streak_milestone":
        return <MilestoneFeedItem feedItem={item} />;

      default:
        return null;
    }
  };

  const animatePullDistance = useCallback(
    (toValue: number) => {
      Animated.spring(pullDistance, {
        toValue,
        useNativeDriver: true,
        tension: 80,
        friction: 10,
      }).start();
    },
    [pullDistance],
  );

  const resetPullDistance = useCallback(() => {
    pullDistanceRef.current = 0;
    animatePullDistance(0);
  }, [animatePullDistance]);

  const handleCustomRefresh = useCallback(async () => {
    if (isPullRefreshing) return;

    setIsPullRefreshing(true);
    animatePullDistance(REFRESH_HOLD_DISTANCE);

    try {
      await refetch();
    } catch (error) {
      console.error("Error refreshing feed", error);
    } finally {
      setIsPullRefreshing(false);
      resetPullDistance();
    }
  }, [animatePullDistance, isPullRefreshing, refetch, resetPullDistance]);

  // Tells pull-to-refresh where the list is, and moves the crew chips.
  const handleListScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const offsetY = Math.max(0, event.nativeEvent.contentOffset.y);
    listScrollYRef.current = offsetY;
    scrollY.setValue(offsetY);
  }, [scrollY]);

  const pullPanResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,

        onMoveShouldSetPanResponderCapture: (_, gestureState) => {
          const isAtTop = listScrollYRef.current <= 0;
          const isPullingDown = gestureState.dy > 8;
          const isMostlyVertical = Math.abs(gestureState.dy) > Math.abs(gestureState.dx);

          return isAtTop && isPullingDown && isMostlyVertical && !isPullRefreshing;
        },

        onPanResponderMove: (_, gestureState) => {
          if (gestureState.dy <= 0) return;

          const dampenedPullDistance = Math.min(MAX_PULL_DISTANCE, gestureState.dy * 0.45);

          pullDistanceRef.current = dampenedPullDistance;
          pullDistance.setValue(dampenedPullDistance);
        },

        onPanResponderRelease: () => {
          if (pullDistanceRef.current >= PULL_DISTANCE_TO_REFRESH) {
            handleCustomRefresh();
            return;
          }

          resetPullDistance();
        },

        onPanResponderTerminate: () => {
          resetPullDistance();
        },
      }),
    [handleCustomRefresh, isPullRefreshing, pullDistance, resetPullDistance],
  );

  const refreshLoaderOpacity = pullDistance.interpolate({
    inputRange: [0, 25, REFRESH_HOLD_DISTANCE],
    outputRange: [0, 0.35, 1],
    extrapolate: "clamp",
  });

  const refreshLoaderTranslateY = pullDistance.interpolate({
    inputRange: [0, REFRESH_HOLD_DISTANCE],
    outputRange: [-26, 4],
    extrapolate: "clamp",
  });

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      {/* HEADER */}
      <View style={styles.header}>
        <Image source={require("@/assets/images/full_logo.png")} style={styles.logo} />

        <TourTarget id={SOCIAL_TOUR_TARGETS.friendsButton} style={styles.tourTarget}>
          <TouchableOpacity
            activeOpacity={0.8}
            style={styles.iconContainer}
            onPress={() => router.push("/(protected)/(tabs)/(feed)/friendsList")}
            accessibilityRole="button"
            accessibilityLabel={pendingCount > 0
              ? `Friends, ${pendingCount > 9 ? "9+" : pendingCount} pending friend request${pendingCount === 1 ? "" : "s"}`
              : "Friends"}
          >
            <FontAwesome5 name="user-friends" size={14} color={Colors.gray} />
            {pendingCount > 0 ? (
              <View pointerEvents="none" style={styles.requestBadge}>
                <ThemedText style={styles.requestBadgeText}>{pendingCount > 9 ? "9+" : pendingCount}</ThemedText>
              </View>
            ) : null}
          </TouchableOpacity>
        </TourTarget>
      </View>

      <View style={styles.content}>
        {hasCrews && (
          <Animated.View
            style={[styles.chipsBar, { transform: [{ translateY: chipsTranslateY }] }]}
            onLayout={(event) => setMeasuredChipsHeight(event.nativeEvent.layout.height)}
          >
            {/* Posts fade out as they pass under the chips, so the chips don't blend into the cards. */}
            <LinearGradient
              pointerEvents="none"
              colors={[Colors.background.primary, Colors.background.primary, CHIPS_FADE_END]}
              locations={[0, 0.6, 1]}
              style={StyleSheet.absoluteFill}
            />
            <CrewFeedChips crews={crews} selectedCrewId={activeCrew?.crewId ?? null} onSelect={selectCrew} />
          </Animated.View>
        )}
        {isLoading ? (
          <View style={[styles.centerState, { paddingTop: chipsHeight }]}>
            <ActivityIndicator color={Colors.icon} />
          </View>
        ) : error ? (
          <View style={styles.centerState}>
            <ThemedText style={styles.errorText}>Error loading feed</ThemedText>
          </View>
        ) : (
          <View style={styles.pullRefreshContainer} {...pullPanResponder.panHandlers}>
            <Animated.View
              pointerEvents="none"
              style={[
                styles.customRefreshLoader,
                {
                  top: chipsHeight,
                  opacity: refreshLoaderOpacity,
                  transform: [{ translateY: refreshLoaderTranslateY }],
                },
              ]}
            >
              <ActivityIndicator color={Colors.accent.primary} />
            </Animated.View>

            <Animated.View style={{ flex: 1, transform: [{ translateY: pullDistance }] }}>
              <FlatList
                ref={listRef}
                data={feedItems}
                keyExtractor={(item) => item.feedItemId}
                renderItem={({ item }) => renderFeedItem(item)}
                contentContainerStyle={[
                  styles.feedList,
                  { paddingTop: styles.feedList.paddingVertical + chipsHeight },
                  feedItems.length === 0 && styles.feedListEmpty,
                ]}
                showsVerticalScrollIndicator={false}
                ListEmptyComponent={activeCrew ? (
                  <View style={styles.centerState}>
                    <ThemedText style={styles.crewEmptyTitle}>No posts from this crew yet</ThemedText>
                    <ThemedText style={styles.crewEmptyBody}>
                      Workouts and milestones from {activeCrew.name} will show up here.
                    </ThemedText>
                  </View>
                ) : (
                  <EmptyFeedState
                    onFindFriends={() => router.push("/(protected)/(tabs)/(feed)/findFriends")}
                    onLogWorkout={() => router.push("/(protected)/(tabs)/(workout)/log" as any)}
                  />
                )}
                onScroll={handleListScroll}
                scrollEventThrottle={16}
                bounces={false}
                overScrollMode="never"
                onEndReachedThreshold={0.5}
                onEndReached={() => {
                  if (hasNextPage && !isFetchingNextPage && !isPullRefreshing) {
                    fetchNextPage();
                  }
                }}
              />
            </Animated.View>
          </View>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  // Border radius here shapes the tour spotlight to match the wrapped button.
  tourTarget: {
    borderRadius: Border.radius.md,
  },

  container: {
    backgroundColor: Colors.background.primary,
    flex: 1,
  },

  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingHorizontal: 24,
    borderBottomWidth: 1,
    borderBottomColor: "#15181c49",
    alignItems: "center",
    height: 65,
  },

  content: {
    flex: 1,
    paddingHorizontal: 24,
    // Keeps the chips from sliding over the header.
    overflow: "hidden",
  },

  // Positioned over the top of the list, edge to edge, so chips scroll off the screen instead of
  // being cut off at the content padding. Its only background is the fade, so the chips float
  // over the posts scrolling behind them.
  chipsBar: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    zIndex: 20,
  },

  pullRefreshContainer: {
    flex: 1,
    overflow: "hidden",
  },

  customRefreshLoader: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
    zIndex: 10,
  },

  builtmodeText: {
    fontSize: 20,
    fontFamily: Typography.family.tertiary.regular,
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

  requestBadge: {
    position: "absolute",
    top: -7,
    right: -7,
    minWidth: 22,
    height: 22,
    paddingHorizontal: 5,
    borderRadius: 11,
    backgroundColor: Colors.accent.primary,
    borderWidth: 2,
    borderColor: Colors.background.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  requestBadgeText: {
    color: Colors.background.primary,
    fontSize: 10,
    lineHeight: 14,
    fontFamily: Typography.family.primary.bold,
  },

  crewEmptyTitle: {
    fontSize: 16,
    fontFamily: Typography.family.primary.bold,
    textAlign: "center",
  },

  crewEmptyBody: {
    fontSize: 13,
    lineHeight: 19,
    color: Colors.text.secondary,
    textAlign: "center",
    marginTop: 6,
  },

  centerState: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },

  errorText: {
    color: Colors.icon,
    fontSize: 12,
  },

  feedList: {
    paddingVertical: 10,
    gap: 15,
  },

  feedListEmpty: {
    flexGrow: 1,
    justifyContent: "center",
    paddingBottom: 70,
  },

  logo: {
    height: 20,
    width: 120,
    resizeMode: "contain",
  },

  emptyStateContainer: {
    alignItems: "center",
  },

  emptyIllustration: {
    width: 260,
    height: 220,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 26,
  },

  feedPreviewCard: {
    position: "absolute",
    width: 128,
    height: 106,
    borderRadius: 22,
    backgroundColor: "rgba(21, 24, 28, 0.58)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.08)",
    padding: 14,
  },

  feedPreviewCardLeft: {
    left: 12,
    top: 38,
    transform: [{ rotate: "-10deg" }],
  },

  feedPreviewCardRight: {
    right: 12,
    top: 48,
    transform: [{ rotate: "8deg" }],
  },

  previewAvatar: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.09)",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 13,
  },

  previewIconRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 14,
  },

  previewCheck: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: Colors.accent.primary,
    alignItems: "center",
    justifyContent: "center",
  },

  previewLine: {
    height: 4,
    width: "82%",
    borderRadius: 99,
    backgroundColor: "rgba(255, 255, 255, 0.08)",
    marginBottom: 7,
  },

  previewLineShort: {
    width: "58%",
  },

  emptyCenterBadge: {
    width: 82,
    height: 82,
    borderRadius: 41,
    backgroundColor: "#15181cdf",
    borderWidth: 1.5,
    borderColor: Colors.accent.primary,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: Colors.icon,
    shadowOpacity: 0.16,
    shadowRadius: 22,
    shadowOffset: { width: 0, height: 0 },
    elevation: 8,
  },

  emptyDot: {
    position: "absolute",
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: Colors.icon,
    opacity: 0.75,
  },

  emptyDotOne: {
    top: 32,
    left: 58,
  },

  emptyDotTwo: {
    right: 34,
    top: 72,
  },

  emptyDotThree: {
    left: 36,
    bottom: 48,
  },

  emptyHeadline: {
    fontSize: 30,
    lineHeight: 36,
    fontFamily: Typography.family.primary.bold,
    textAlign: "center",
    marginBottom: 12,
  },

  emptyBody: {
    color: Colors.icon,
    fontSize: 16,
    lineHeight: 24,
    textAlign: "center",
    maxWidth: 315,
    marginBottom: 34,
  },

  primaryEmptyButton: {
    width: "100%",
    height: 56,
    borderRadius: 18,
    backgroundColor: Colors.accent.primary,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 14,
  },

  primaryEmptyButtonText: {
    color: Colors.background.primary,
    fontSize: 17,
    fontFamily: Typography.family.primary.bold,
  },

  secondaryEmptyButton: {
    width: "100%",
    height: 56,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 28,
  },

  secondaryEmptyButtonText: {
    color: Colors.accent.primary,
    fontSize: 17,
    fontFamily: Typography.family.primary.semibold,
  },

  emptyPrivacyRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },

  emptyPrivacyText: {
    color: Colors.icon,
    fontSize: 14,
  },
});
