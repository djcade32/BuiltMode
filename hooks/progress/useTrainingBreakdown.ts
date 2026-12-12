import { useQuery } from "@/hooks/useQuery";
import dayjs from "@/lib/dayjs";
import { getRangeStartWeekId, getTrainingBreakdown, ProgressRange } from "@/lib/utils/progress";
import { getWorkoutTypeCounts } from "@/services/workout-service";
import { useUserStore } from "@/stores/user-store";
import { getWeekId } from "@builtmode/shared";
import { useMemo } from "react";

/** Workouts by type for the selected range, for Training Breakdown on the Progress tab. */
export const useTrainingBreakdown = (range: ProgressRange) => {
  const user = useUserStore((state) => state.user);
  const uid = user?.uid ?? "";
  const timezone = user?.homeTimezone;

  const currentWeekId = timezone ? getWeekId(new Date(), timezone) : "";
  const startWeekId = currentWeekId ? getRangeStartWeekId(range, currentWeekId) : null;
  // Weeks reset Monday at 4:00 AM in the user's home timezone.
  const since = startWeekId && timezone ? dayjs.tz(`${startWeekId} 04:00`, timezone).toDate() : null;

  const query = useQuery({
    queryKey: ["progress-workout-types", uid],
    queryFn: getWorkoutTypeCounts,
    // The ISO string keeps the query key stable between renders.
    params: { uid, since: since?.toISOString() ?? null },
    enabled: !!uid && !!timezone,
  });

  const counts = query.data;
  const data = useMemo(() => (counts ? getTrainingBreakdown(counts) : null), [counts]);
  return { ...query, data };
};
