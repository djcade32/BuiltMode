import FeedItemView from "@/components/feed/FeedItemView";
import { ThemedText } from "@/components/themed-text";
import { Colors, Typography } from "@/constants/theme";
import { useUserFeedInfinite } from "@/hooks/social/useUserFeedInfinite";
import { usePublicProfiles } from "@/hooks/user/usePublicProfile";
import { isCrewPost } from "@builtmode/shared";
import { useMemo, useState } from "react";
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, View } from "react-native";

type Props = { uid: string; crewId: string; crewName: string; memberUids: string[] };

/** The crew's posts: the viewer's feed, showing only this crew's members and its own posts. */
export default function CrewFeedList({ uid, crewId, crewName, memberUids }: Props) {
  const { data, isLoading, error, refetch, hasNextPage, fetchNextPage, isFetchingNextPage } =
    useUserFeedInfinite(uid, 15, [crewId, ...memberUids]);
  // Only a pull shows the spinner. Tying it to background refetches leaves a gap on iOS.
  const [isPullRefreshing, setIsPullRefreshing] = useState(false);

  const feedItems = useMemo(() => data?.pages.flatMap((page) => page.items) ?? [], [data]);
  // A crew post's author is the crew, which has no personal profile.
  const actorUids = useMemo(() => Array.from(new Set(
    feedItems.filter((item) => !isCrewPost(item.type)).map((item) => item.actorUid),
  )), [feedItems]);
  usePublicProfiles(actorUids);

  const pullToRefresh = async () => {
    setIsPullRefreshing(true);
    await refetch();
    setIsPullRefreshing(false);
  };

  if (isLoading) return <ActivityIndicator accessibilityLabel="Loading crew feed" color={Colors.icon} style={styles.state} />;
  if (error) return <ThemedText style={[styles.state, styles.body]}>Error loading feed</ThemedText>;

  return (
    <FlatList
      data={feedItems}
      keyExtractor={(item) => item.feedItemId}
      renderItem={({ item }) => <FeedItemView item={item} />}
      contentContainerStyle={[styles.list, feedItems.length === 0 && styles.listEmpty]}
      showsVerticalScrollIndicator={false}
      refreshControl={<RefreshControl refreshing={isPullRefreshing} onRefresh={pullToRefresh} tintColor={Colors.icon} />}
      ListEmptyComponent={(
        <View>
          <ThemedText style={styles.title}>No posts from this crew yet</ThemedText>
          <ThemedText style={styles.body}>Workouts and milestones from {crewName} will show up here.</ThemedText>
        </View>
      )}
      ListFooterComponent={isFetchingNextPage ? <ActivityIndicator color={Colors.icon} style={styles.footer} /> : null}
      onEndReachedThreshold={0.5}
      onEndReached={() => {
        if (hasNextPage && !isFetchingNextPage && !isPullRefreshing) void fetchNextPage();
      }}
    />
  );
}

const styles = StyleSheet.create({
  // Same side spacing as the main Feed.
  list: { paddingHorizontal: 24, paddingVertical: 10, gap: 15, paddingBottom: 48 },
  listEmpty: { flexGrow: 1, justifyContent: "center" },
  state: { paddingVertical: 48 },
  title: { fontSize: 16, fontFamily: Typography.family.primary.bold, textAlign: "center" },
  body: { fontSize: 13, lineHeight: 19, color: Colors.text.secondary, textAlign: "center", marginTop: 6 },
  footer: { paddingVertical: 16 },
});
