import { useQuery } from "@/hooks/useQuery";
import { useCustomExercises } from "@/hooks/workouts/useCustomExercises";
import { countLoggedSets } from "@/lib/utils/buildWorkoutShareCard";
import { getMuscleWorkoutCounts, getRangeStart, type ProgressRange } from "@/lib/utils/progress";
import { fetchUserStats } from "@/services/user-service";
import { getWorkoutsSince } from "@/services/workout-service";
import { useUserStore } from "@/stores/user-store";
import { getExerciseId } from "@builtmode/shared";
import { useQuery as useTanstackQuery } from "@tanstack/react-query";
import { useMemo } from "react";

/** Only what counting muscles needs, so whole workouts aren't kept in memory. */
async function loadLoggedExercises(uid: string, since: Date | null) {
  const workouts = await getWorkoutsSince(uid, since);
  return workouts.map(({ exercises }) =>
    exercises.map((exercise) => ({ exerciseId: getExerciseId(exercise), setCount: countLoggedSets(exercise) })));
}

/** How many workouts trained each muscle in the selected range, for Muscles Trained on the Progress tab. */
export const useMusclesTrained = (range: ProgressRange) => {
  const user = useUserStore((state) => state.user);
  const uid = user?.uid ?? "";
  const timezone = user?.homeTimezone;
  const since = timezone ? getRangeStart(range, timezone) : null;

  // Same key as useProgressData, so both share one cached copy.
  const stats = useQuery({ queryKey: ["user-stats", uid], queryFn: fetchUserStats, params: { uid }, enabled: !!uid });
  const totalWorkouts = stats.data?.totalWorkoutsLogged ?? 0;

  // This reads every workout in the range. Saved workouts never change, so it only loads
  // again when the range moves or the total shows that another workout was logged.
  const workouts = useTanstackQuery({
    queryKey: ["progress-muscles", uid, since?.toISOString() ?? null, totalWorkouts],
    queryFn: () => loadLoggedExercises(uid, since),
    enabled: !!uid && !!timezone && stats.isSuccess,
    staleTime: Infinity,
  });
  const customExercises = useCustomExercises(uid, true);

  const loggedExercises = workouts.data;
  const savedExercises = customExercises.exercises;
  const data = useMemo(
    () => getMuscleWorkoutCounts(loggedExercises ?? [], savedExercises),
    [loggedExercises, savedExercises],
  );

  const hasStatsError = stats.isError && !stats.data;
  const isError = hasStatsError || workouts.isError || !!customExercises.error;
  const refetch = async () => {
    if (hasStatsError) await stats.refetch();
    if (workouts.isError) await workouts.refetch();
    if (customExercises.error) await customExercises.refetch();
  };

  return { data, isPending: !isError && (workouts.isPending || customExercises.isLoading), isError, refetch };
};
