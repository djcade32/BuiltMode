import { useInfiniteQuery } from "@tanstack/react-query";
import { getMilestoneHistory, MilestoneHistoryCursor } from "@/services/milestone-service";
import { useFocusEffect } from "expo-router";
import { useCallback } from "react";
import { AppState } from "react-native";

export function useMilestoneHistory(uid: string, pageSize = 20) {
  const query = useInfiniteQuery({
    queryKey: ["milestone-history", uid, pageSize],
    initialPageParam: null as MilestoneHistoryCursor | null,
    queryFn: ({ pageParam }) => getMilestoneHistory(uid, pageSize, pageParam),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: !!uid,
    staleTime: 60000,
  });
  const { refetch } = query;
  useFocusEffect(useCallback(() => {
    if (!uid) return;
    void refetch();
    const listener = AppState.addEventListener("change", (state) => {
      if (state === "active") void refetch();
    });
    return () => listener.remove();
  }, [uid, refetch]));
  return { ...query, items: query.data?.pages.flatMap((page) => page.items) ?? [] };
}
