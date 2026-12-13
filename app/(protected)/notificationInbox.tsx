import NotificationRow from "@/components/notifications/NotificationRow";
import { ThemedText } from "@/components/themed-text";
import { Border, Colors, Typography } from "@/constants/theme";
import { InfinitePage, useInfiniteQuery } from "@/hooks/useInfiniteQuery";
import {
  clearNotifications,
  getNotifications,
  InboxNotification,
  markNotificationsSeen,
} from "@/services/notification-inbox-service";
import { openInboxNotification } from "@/services/notification-service";
import { useUserStore } from "@/stores/user-store";
import { FontAwesome6 } from "@expo/vector-icons";
import { InfiniteData, useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import type { QueryDocumentSnapshot } from "firebase/firestore";
import { useEffect } from "react";
import { ActivityIndicator, Alert, FlatList, Pressable, StyleSheet, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

type NotificationPages = InfiniteData<InfinitePage<InboxNotification, QueryDocumentSnapshot>>;

/** Every saved notification, newest first. Opened from the bell on Home. */
export default function NotificationInbox() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const uid = useUserStore((state) => state.user?.uid) ?? "";
  const queryKey = ["notifications", uid];
  const query = useInfiniteQuery({
    queryKey,
    queryFn: getNotifications,
    params: { uid },
    limit: 20,
    enabled: !!uid,
  });
  const { hasNextPage, isFetching, isFetchNextPageError, fetchNextPage } = query;

  const notifications = query.data?.pages.flatMap((page) => page.items) ?? [];
  const isEmpty = notifications.length === 0;
  const newestMs = notifications[0]?.createdAt.toMillis();
  const hasUnseen = notifications.some((notification) => notification.isUnseen);

  // The list is not reloaded afterwards, so new notifications stay highlighted during this visit.
  useEffect(() => {
    if (!hasUnseen || newestMs === undefined) return;
    markNotificationsSeen({ throughMs: newestMs })
      .catch((error) => console.warn("Unable to mark notifications as seen:", error));
  }, [hasUnseen, newestMs]);

  // Clearing every loaded row one by one leaves nothing to scroll, so load the next page here.
  useEffect(() => {
    if (isEmpty && hasNextPage && !isFetching && !isFetchNextPageError) void fetchNextPage();
  }, [isEmpty, hasNextPage, isFetching, isFetchNextPageError, fetchNextPage]);

  const showClearError = () => {
    Alert.alert("Unable to clear notifications", "Please check your connection and try again.");
    void query.refetch();
  };

  const clearOne = useMutation({
    mutationFn: (notificationId: string) => clearNotifications({ notificationId }),
    // Remove the row right away. If the request fails, showClearError reloads the list.
    onMutate: async (notificationId) => {
      await queryClient.cancelQueries({ queryKey });
      queryClient.setQueriesData<NotificationPages>({ queryKey }, (data) => data && {
        ...data,
        pages: data.pages.map((page) => ({
          ...page,
          items: page.items.filter((notification) => notification.id !== notificationId),
        })),
      });
    },
    onError: showClearError,
  });

  const clearAll = useMutation({
    mutationFn: (throughMs: number) => clearNotifications({ throughMs }),
    onSuccess: () => query.refetch(),
    onError: showClearError,
  });

  const confirmClearAll = () => {
    if (newestMs === undefined) return;
    Alert.alert("Clear all notifications?", "This permanently deletes your notification history.", [
      { text: "Cancel", style: "cancel" },
      { text: "Clear all", style: "destructive", onPress: () => clearAll.mutate(newestMs) },
    ]);
  };

  // Close the inbox first, so going back works the same as after a lock screen tap.
  const open = (notification: InboxNotification) => {
    router.back();
    openInboxNotification(notification.data);
  };

  return (
    <SafeAreaView style={styles.screen} edges={["top"]}>
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel="Back"
        >
          <FontAwesome6 name="arrow-left" size={14} color={Colors.gray} />
        </TouchableOpacity>
        <ThemedText style={styles.headerText}>NOTIFICATIONS</ThemedText>
        <View style={styles.headerAction}>
          {isEmpty ? null : (
            <TouchableOpacity
              onPress={confirmClearAll}
              disabled={clearAll.isPending}
              hitSlop={12}
              accessibilityRole="button"
              accessibilityLabel="Clear all notifications"
            >
              {clearAll.isPending
                ? <ActivityIndicator size="small" color={Colors.icon} />
                : <ThemedText style={styles.clearAllText}>Clear all</ThemedText>}
            </TouchableOpacity>
          )}
        </View>
      </View>
      <FlatList
        data={notifications}
        keyExtractor={(notification) => notification.id}
        renderItem={({ item }) => (
          <NotificationRow
            notification={item}
            onOpen={open}
            onClear={({ id }) => clearOne.mutate(id)}
          />
        )}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshing={query.isRefetching && !query.isFetchingNextPage}
        onRefresh={() => void query.refetch()}
        onEndReachedThreshold={0.4}
        onEndReached={() => {
          if (hasNextPage && !isFetching && !isFetchNextPageError) void fetchNextPage();
        }}
        ListEmptyComponent={
          query.isError ? (
            <Pressable accessibilityRole="button" onPress={() => void query.refetch()}>
              <ThemedText style={styles.muted}>Unable to load notifications. Tap to retry.</ThemedText>
            </Pressable>
          ) : query.isPending || hasNextPage ? (
            <ActivityIndicator color={Colors.icon} accessibilityLabel="Loading notifications" />
          ) : (
            <ThemedText style={styles.muted}>You&apos;re all caught up.</ThemedText>
          )
        }
        ListFooterComponent={
          isEmpty ? null : query.isFetchingNextPage ? (
            <ActivityIndicator style={styles.footer} color={Colors.icon} />
          ) : isFetchNextPageError ? (
            <Pressable style={styles.footer} accessibilityRole="button" onPress={() => void fetchNextPage()}>
              <ThemedText style={styles.muted}>Unable to load more. Tap to retry.</ThemedText>
            </Pressable>
          ) : null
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
    flex: 1,
    textAlign: "center",
    fontSize: 16,
    lineHeight: 24,
    letterSpacing: 0.4,
    fontFamily: Typography.family.primary.semibold,
  },
  // Both sides are equally wide, which keeps the title centered.
  backButton: {
    width: 40,
    height: 40,
    marginRight: 24,
    backgroundColor: Colors.background.secondary,
    borderColor: Colors.cardBorder,
    borderWidth: 1,
    borderRadius: Border.radius.md,
    justifyContent: "center",
    alignItems: "center",
  },
  headerAction: {
    width: 64,
    alignItems: "flex-end",
  },
  clearAllText: {
    fontSize: 13,
    color: Colors.accent.primary,
    fontFamily: Typography.family.primary.medium,
  },
  content: {
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 40,
  },
  separator: {
    height: 10,
  },
  footer: {
    paddingTop: 20,
  },
  muted: {
    fontSize: 12,
    lineHeight: 18,
    color: Colors.text.secondary,
    textAlign: "center",
  },
});
