import { useQuery } from "@/hooks/useQuery";
import type { HealthWorkoutTimes } from "@/modules/builtmode-healthkit";
import { getWorkoutCalories, type WorkoutCalories } from "@/services/apple-health-service";

// Watches send calories to the health app in blocks, often after the workout has ended.
const RECHECK_INTERVAL_MS = 15_000;

/** Calories for a workout the signed-in user logged, or null when none are available. */
export function useWorkoutCalories(
  uid?: string,
  sessionId?: string,
  savedTimes?: HealthWorkoutTimes,
): WorkoutCalories | null {
  const { data } = useQuery({
    queryKey: ["workout-calories"],
    queryFn: getWorkoutCalories,
    params: { uid: uid ?? "", sessionId: sessionId ?? "", savedTimes },
    enabled: !!uid && !!sessionId,
    refetchInterval: RECHECK_INTERVAL_MS,
  });
  return data ?? null;
}
