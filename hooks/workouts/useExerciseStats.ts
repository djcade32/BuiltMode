import { useInfiniteQuery } from "@/hooks/useInfiniteQuery";
import { useQuery } from "@/hooks/useQuery";
import {
  getAllExerciseStats,
  getExerciseStats,
  getExerciseStatsList,
  getExerciseWorkouts,
  getMostTrainedExercises,
  getRecentRecords,
  getRecordHistory,
} from "@/services/exercise-stats-service";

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
