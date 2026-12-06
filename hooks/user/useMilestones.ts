import { Milestone } from "@/packages/shared/src/schemas/milestone";
import { getMilestones, updateMilestone } from "@/services/milestone-service";
import { useUserStore } from "@/stores/user-store";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { AppState } from "react-native";

export function useMilestones(uid: string) {
  const client = useQueryClient();
  const busy = useRef(false);
  const [isPending, setPending] = useState(false);
  const [now, setNow] = useState(Date.now);
  const queryKey = ["milestones", uid];
  const query = useQuery({ queryKey, queryFn: () => getMilestones(uid), enabled: !!uid, staleTime: 60000 });
  const { refetch } = query;
  useFocusEffect(
    useCallback(() => {
      if (!uid) return;
      const refresh = () => {
        setNow(Date.now());
        void refetch();
      };
      refresh();
      const timer = setInterval(() => {
        if (AppState.currentState === "active") refresh();
      }, 60000);
      const listener = AppState.addEventListener("change", (state) => {
        if (state === "active") refresh();
      });
      return () => {
        clearInterval(timer);
        listener.remove();
      };
    }, [uid, refetch]),
  );

  const act = async (id: string, action: "share" | "dismiss") => {
    if (busy.current || useUserStore.getState().user?.uid !== uid) return false;
    busy.current = true;
    setPending(true);
    try {
      const result = await updateMilestone(id, action);
      await client.cancelQueries({ queryKey });
      client.setQueryData<Milestone[]>(queryKey, (items) =>
        items?.map((item) =>
          item.id !== id
            ? item
            : {
                ...item,
                ...(action === "share"
                  ? { sharedAt: Date.now(), feedItemId: result.feedItemId, sharedVia: result.sharedVia ?? "manual" }
                  : { dismissedAt: Date.now() }),
              },
        ),
      );
      if (action === "share") {
        void client.invalidateQueries({ queryKey: ["user-feed"] });
        void client.invalidateQueries({ queryKey: ["milestone-history", uid] });
      }
      void client.invalidateQueries({ queryKey });
      return useUserStore.getState().user?.uid === uid;
    } finally {
      busy.current = false;
      setPending(false);
    }
  };
  const milestone = query.data
    ?.filter((item) => !item.dismissedAt && (!item.sharedAt || item.sharedVia === "automatic") && item.expiresAt > now)
    .sort((a, b) => b.achievedAt - a.achievedAt)[0];
  return { milestone, isPending, act };
}
