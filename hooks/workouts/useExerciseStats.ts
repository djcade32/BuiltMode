import { useInfiniteQuery } from "@/hooks/useInfiniteQuery";
import { useQuery } from "@/hooks/useQuery";
import type { Workout } from "@/functions/src/types/workout";
import type { UpdateExerciseRecordsRequest } from "@/packages/shared/src/schemas/exerciseStats";
import {
  getAllExerciseStats,
  getExerciseStats,
  getExerciseStatsList,
  getExerciseWorkouts,
  getMostTrainedExercises,
  getRecentRecords,
  getRecordHistory,
  updateExerciseRecords,
} from "@/services/exercise-stats-service";
import { useMutation, useQueries, useQueryClient } from "@tanstack/react-query";

/** PRs and totals for one exercise. `data` is null when the exercise has never been logged. */
export const useExerciseStats = (uid: string, exerciseId: string) =>
  useQuery({
    queryKey: ["exercise-stats", uid, exerciseId],
    queryFn: getExerciseStats,
    params: { uid, exerciseId },
    enabled: !!uid && !!exerciseId,
  });

/** Every PR ever set for one exercise, oldest first, for the progress chart. */
export const useRecordHistory = (uid: string, exerciseId: string) =>
  useQuery({
    queryKey: ["exercise-record-history", uid, exerciseId],
    queryFn: getRecordHistory,
    params: { uid, exerciseId },
    enabled: !!uid && !!exerciseId,
  });

/** The workouts that include one exercise, newest first. */
export const useExerciseWorkoutsInfinite = (uid: string, exerciseId: string, limit = 10) =>
  useInfiniteQuery({
    queryKey: ["exercise-workouts", uid, exerciseId],
    queryFn: getExerciseWorkouts,
    params: { uid, exerciseId },
    limit,
    enabled: !!uid && !!exerciseId,
  });

/** Enough to find one with the same metric without reading much history. */
const LAST_WORKOUTS_LIMIT = 5;
const LAST_WORKOUTS_RETRY_MS = 60_000;

/**
 * The latest workouts for each exercise in the active workout, by exercise ID and newest first.
 * They load in the background as soon as the workout opens, so they are still there if the signal drops.
 */
export const useLastWorkouts = (uid: string, exerciseIds: string[]): Record<string, Workout[]> => {
  const uniqueIds = [...new Set(exerciseIds)];
  const results = useQueries({
    queries: uniqueIds.map((exerciseId) => ({
      queryKey: ["exercise-last-workouts", uid, exerciseId],
      queryFn: async () =>
        (await getExerciseWorkouts({ params: { uid, exerciseId }, limit: LAST_WORKOUTS_LIMIT })).items,
      enabled: !!uid,
      // Firestore returns an empty list while offline, so check again until something is found.
      refetchInterval: (query: { state: { data?: Workout[] } }) =>
        query.state.data?.length ? false : LAST_WORKOUTS_RETRY_MS,
    })),
  });
  return Object.fromEntries(uniqueIds.map((exerciseId, index) => [exerciseId, results[index].data ?? []]));
};

/** Every exercise the user has logged, most recently trained first. */
export const useExerciseStatsListInfinite = (uid: string, limit = 20) =>
  useInfiniteQuery({
    queryKey: ["exercise-stats-list", uid],
    queryFn: getExerciseStatsList,
    params: { uid },
    limit,
    enabled: !!uid,
  });

/** The exercises with the newest PRs, for Recent PRs on the Progress tab. */
export const useRecentRecords = (uid: string, count = 3) =>
  useQuery({
    queryKey: ["exercise-recent-records", uid],
    queryFn: getRecentRecords,
    params: { uid, count },
    enabled: !!uid,
  });

/** The exercises trained in the most workouts, for Most Trained on the Progress tab. */
export const useMostTrainedExercises = (uid: string, count = 3) =>
  useQuery({
    queryKey: ["exercise-most-trained", uid],
    queryFn: getMostTrainedExercises,
    params: { uid, count },
    enabled: !!uid,
  });

/** Every exercise the user has logged, for the searchable exercise list. */
export const useAllExerciseStats = (uid: string) =>
  useQuery({
    queryKey: ["exercise-stats-all", uid],
    queryFn: getAllExerciseStats,
    params: { uid },
    enabled: !!uid,
  });

/** The PRs an exercise would have without the given set. Changes nothing. */
export const useRecordRemovalPreview = (
  uid: string,
  exerciseId: string,
  set: { sessionId: string; setId: string } | null,
) =>
  useQuery({
    queryKey: ["exercise-record-removal-preview", uid],
    queryFn: updateExerciseRecords,
    params: {
      action: "removeSet" as const, exerciseId, sessionId: set?.sessionId ?? "", setId: set?.setId ?? "", dryRun: true,
    },
    enabled: !!uid && !!set,
  });

/** Everything that shows an exercise's PRs. Totals and past workouts don't change. */
const RECORD_QUERY_KEYS = [
  "exercise-stats",
  "exercise-record-history",
  "exercise-stats-list",
  "exercise-stats-all",
  "exercise-recent-records",
  "exercise-most-trained",
];

/** Removes a PR, starts an exercise fresh or undoes that, then reloads its PRs everywhere. */
export const useUpdateExerciseRecords = (uid: string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (request: UpdateExerciseRecordsRequest) => updateExerciseRecords({ params: request }),
    // Also after an error, since the change may have saved before the connection dropped.
    onSettled: () =>
      Promise.all(RECORD_QUERY_KEYS.map((key) => queryClient.invalidateQueries({ queryKey: [key, uid] }))),
  });
};
