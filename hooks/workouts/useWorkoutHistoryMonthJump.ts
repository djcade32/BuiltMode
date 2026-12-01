import { useUserWorkoutsInfinite } from "@/hooks/workouts/useUserWorkoutsInfinite";
import { getWorkoutHistoryMonth } from "@/lib/utils/workoutHistoryMonths";
import { getUserWorkoutMonths } from "@/services/workout-service";
import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";

type History = ReturnType<typeof useUserWorkoutsInfinite>;

export function useWorkoutHistoryMonthJump(uid: string, visible: boolean, history: History) {
  const monthsQuery = useQuery({
    queryKey: ["workout-history-months", uid, Intl.DateTimeFormat().resolvedOptions().timeZone],
    queryFn: ({ signal }) => getUserWorkoutMonths(uid, signal),
    enabled: !!uid && visible,
    retry: false,
  });
  const operation = useRef(0);
  const busy = useRef(false);
  const [isJumping, setIsJumping] = useState(false);
  const [pagesLoaded, setPagesLoaded] = useState(0);
  const [jumpError, setJumpError] = useState<string | null>(null);
  const [operationUid, setOperationUid] = useState(uid);

  const cancel = useCallback(() => {
    operation.current += 1;
    busy.current = false;
    setIsJumping(false);
    setJumpError(null);
  }, []);

  useEffect(() => () => { operation.current += 1; busy.current = false; }, [uid]);

  const jumpToMonth = async (month: string): Promise<boolean> => {
    if (busy.current || !monthsQuery.data?.includes(month)) return false;
    busy.current = true;
    const token = ++operation.current;
    setIsJumping(true);
    setOperationUid(uid);
    setPagesLoaded(0);
    setJumpError(null);
    try {
      let result: Pick<History, "data" | "isError" | "hasNextPage"> = history;
      if (!result.data) {
        const refreshed = await history.refetch();
        result = { ...refreshed, hasNextPage: refreshed.data?.pages.at(-1)?.hasMore ?? false };
      }
      while (token === operation.current) {
        const workouts = result.data?.pages.flatMap((page) => page.items) ?? [];
        if (workouts.some((workout) => getWorkoutHistoryMonth(workout.completedAt) === month)) return true;
        if (result.isError) throw new Error("Unable to load workouts. Please try again.");
        if (!result.hasNextPage || (workouts.length && getWorkoutHistoryMonth(workouts[workouts.length - 1].completedAt) < month)) {
          throw new Error("No workouts remain in that month. Reopen the picker to refresh available months.");
        }
        const previousPages = result.data?.pages.length ?? 0;
        result = await history.fetchNextPage({ cancelRefetch: false });
        if (token !== operation.current) return false;
        if (result.isError) throw new Error("Unable to load workouts. Please try again.");
        if ((result.data?.pages.length ?? 0) <= previousPages) {
          throw new Error("Workouts are still loading. Please try again.");
        }
        setPagesLoaded((count) => count + 1);
      }
      return false;
    } catch (error) {
      if (token === operation.current) {
        setJumpError(error instanceof Error ? error.message : "Unable to load workouts. Please try again.");
      }
      return false;
    } finally {
      if (token === operation.current) {
        busy.current = false;
        setIsJumping(false);
      }
    }
  };

  return { monthsQuery, jumpToMonth, cancel,
    isJumping: operationUid === uid && isJumping,
    pagesLoaded: operationUid === uid ? pagesLoaded : 0,
    jumpError: operationUid === uid ? jumpError : null,
  };
}
