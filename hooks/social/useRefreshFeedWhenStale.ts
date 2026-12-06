import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef } from "react";
import { AppState } from "react-native";

// Friends post a few times a day at most, so 30 minutes keeps the feed
// current without re-reading every loaded page on each tab switch.
export const FEED_STALE_TIME_MS = 30 * 60 * 1000;

type FeedQueryState = {
  dataUpdatedAt: number;
  isFetching: boolean;
  refetch: () => Promise<unknown>;
};

/**
 * Refetches the feed when it is older than FEED_STALE_TIME_MS and the user
 * comes back to it: by switching to the feed tab, or by returning the app to
 * the foreground while the feed tab is showing.
 */
export function useRefreshFeedWhenStale(feed: FeedQueryState) {
  // Read the latest query state from a ref so the focus effect does not
  // re-run (and refetch) every time a fetch starts or finishes.
  const latestFeed = useRef(feed);
  useEffect(() => {
    latestFeed.current = feed;
  });

  useFocusEffect(
    useCallback(() => {
      const refreshIfStale = () => {
        const { dataUpdatedAt, isFetching, refetch } = latestFeed.current;
        const hasData = dataUpdatedAt > 0;
        const isStale = Date.now() - dataUpdatedAt > FEED_STALE_TIME_MS;
        if (hasData && isStale && !isFetching) void refetch();
      };

      refreshIfStale();
      const subscription = AppState.addEventListener("change", (state) => {
        if (state === "active") refreshIfStale();
      });
      return () => subscription.remove();
    }, []),
  );
}
