import { useQuery } from "@/hooks/useQuery";
import dayjs from "@/lib/dayjs";
import {
  formatRangeLabel,
  getConsistencyChart,
  getModeScoreTrend,
  getRangeStartWeekId,
  getTrainingSummary,
  ProgressRange,
} from "@/lib/utils/progress";
import {
  fetchUserMonthAggregatesInRange,
  fetchUserStats,
  fetchUserWeekAggregatesInRange,
} from "@/services/user-service";
import { useUserStore } from "@/stores/user-store";
import { getWeekId } from "@builtmode/shared";
import { useMemo } from "react";

/** Everything the Progress screen's Consistency section shows for the selected range. */
export const useProgressData = (range: ProgressRange) => {
  const user = useUserStore((state) => state.user);
  const uid = user?.uid ?? "";
  const timezone = user?.homeTimezone;

  const now = new Date();
  const currentWeekId = timezone ? getWeekId(now, timezone) : "";
  const todayKey = timezone ? dayjs(now).tz(timezone).format("YYYY-MM-DD") : "";
  const startWeekId = currentWeekId ? getRangeStartWeekId(range, currentWeekId) : null;

  const weeksQuery = useQuery({
    queryKey: ["progress-weeks", uid],
    queryFn: fetchUserWeekAggregatesInRange,
    params: { uid, startWeekId, endWeekId: currentWeekId },
    enabled: !!uid && !!currentWeekId,
  });

  const monthsQuery = useQuery({
    queryKey: ["progress-months", uid],
    queryFn: fetchUserMonthAggregatesInRange,
    params: { uid, startMonthId: startWeekId?.slice(0, 7) ?? null, endMonthId: todayKey.slice(0, 7) },
    enabled: !!uid && !!todayKey,
  });

  // Same key as Home and Profile, so all three share one cached copy.
  const statsQuery = useQuery({
    queryKey: ["user-stats", uid],
    queryFn: fetchUserStats,
    params: { uid },
    enabled: !!uid,
  });

  const weeks = weeksQuery.data;
  const months = monthsQuery.data;
  const liveScore = statsQuery.data?.modeScore;

  const data = useMemo(() => {
    if (!weeks || !months) return null;
    // All Time starts at the user's first week.
    const startDateKey = startWeekId ?? weeks[0]?.weekId ?? todayKey;
    return {
      rangeLabel: formatRangeLabel(startDateKey, todayKey),
      summary: getTrainingSummary({ weeks, months, startDateKey: startWeekId, endDateKey: todayKey, currentWeekId }),
      modeScore: getModeScoreTrend(weeks, currentWeekId, liveScore),
      consistency: getConsistencyChart(weeks, currentWeekId),
    };
  }, [weeks, months, liveScore, startWeekId, todayKey, currentWeekId]);

  const refetch = () =>
    Promise.all([weeksQuery.refetch(), monthsQuery.refetch(), statsQuery.refetch()]);

  return {
    data,
    isLoading: weeksQuery.isLoading || monthsQuery.isLoading,
    isError: weeksQuery.isError || monthsQuery.isError,
    refetch,
  };
};
