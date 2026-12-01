import dayjs from "@/lib/dayjs";
import { buildWorkoutActivity, getWorkoutActivityRange } from "@/lib/utils/workoutActivity";
import { fetchUserMonthAggregate } from "@/services/user-service";
import { useUserStore } from "@/stores/user-store";
import { useQuery } from "@tanstack/react-query";
import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { AppState } from "react-native";

export function useWorkoutActivity() {
  const { user } = useUserStore();
  const uid = user?.uid;
  const timezone = user?.homeTimezone;
  const [now, setNow] = useState(Date.now);
  const today = dayjs(now).tz(timezone || "UTC").format("YYYY-MM-DD");
  const query = useQuery({
    queryKey: ["workout-activity", uid, today],
    enabled: !!uid && !!timezone,
    queryFn: async () => {
      const aggregates = await Promise.all(getWorkoutActivityRange(today).monthIds.map((monthId) =>
        fetchUserMonthAggregate({ params: { uid: uid!, monthId } }),
      ));
      return Object.assign({}, ...aggregates.map((aggregate) => aggregate?.workoutCountByDate ?? {})) as Record<string, number>;
    },
  });
  const { refetch } = query;

  useFocusEffect(useCallback(() => {
    if (!uid || !timezone) return;
    const updateDate = () => {
      const currentTime = Date.now();
      const changed = dayjs(currentTime).tz(timezone).format("YYYY-MM-DD") !== today;
      if (changed) setNow(currentTime);
      return changed;
    };
    const refresh = () => {
      // A changed date fetches through the new query key instead.
      if (!updateDate()) void refetch();
    };
    refresh();
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") refresh();
    });
    const interval = setInterval(() => {
      if (AppState.currentState === "active") updateDate();
    }, 60_000);
    return () => {
      subscription.remove();
      clearInterval(interval);
    };
  }, [uid, timezone, today, refetch]));

  return {
    ...query,
    available: !!uid && !!timezone,
    activity: buildWorkoutActivity(today, query.data ?? {}),
  };
}
