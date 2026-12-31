import type { Workout } from "@/functions/src/types/workout";
import { buildWorkoutShareCard, type WorkoutShareCardData } from "@/lib/utils/buildWorkoutShareCard";
import { formatPastWorkoutDate, getPastWorkoutRecords, getWeekAtWorkout } from "@/lib/utils/pastWorkoutShare";
import { getCustomExercises } from "@/services/custom-exercise-service";
import { getRecordHistory } from "@/services/exercise-stats-service";
import { fetchActiveDateKeys, fetchUserWeekAggregate } from "@/services/user-service";
import { getExerciseId } from "@builtmode/shared";
import { Image } from "expo-image";
import { useState } from "react";

/** How long sharing waits for each extra before opening without it. */
const LOAD_TIMEOUT_MS = 8_000;

type PastWorkout = Workout & { photoUrl?: string | null };
type PastWorkoutShare = { data: WorkoutShareCardData; photoUri: string | null };

/** The fallback when the request fails or takes too long, so sharing still opens without it. */
async function loadOr<T>(request: Promise<T>, fallback: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<T>((resolve) => {
    timer = setTimeout(() => resolve(fallback), LOAD_TIMEOUT_MS);
  });
  try {
    return await Promise.race([request, timeout]);
  } catch {
    return fallback;
  } finally {
    clearTimeout(timer);
  }
}

async function loadWeek({ uid, weekId, localDateKey }: PastWorkout) {
  const params = { uid, weekId };
  const [week, activeDateKeys] = await Promise.all([
    fetchUserWeekAggregate({ params }),
    fetchActiveDateKeys({ params }),
  ]);
  return getWeekAtWorkout(week, activeDateKeys, localDateKey);
}

async function loadRecords({ uid, sessionId, exercises }: PastWorkout) {
  const ids = new Set(exercises.map(getExerciseId).filter((id): id is string => id !== null));
  const histories = await Promise.all(
    [...ids].map(async (exerciseId) => [exerciseId, await getRecordHistory({ params: { uid, exerciseId } })] as const),
  );
  return getPastWorkoutRecords(sessionId, exercises, new Map(histories));
}

/** Copies the photo to the phone, because Instagram on Android can't open a web address. */
async function loadPhoto(photoUrl?: string | null): Promise<string | null> {
  if (!photoUrl || !(await Image.prefetch(photoUrl, "disk"))) return null;
  const path = await Image.getCachePathAsync(photoUrl);
  if (!path) return null;
  return path.startsWith("file://") ? path : `file://${path}`;
}

/** Prepares one of the user's past workouts for the share sheet. Loads nothing until `open` is called. */
export function usePastWorkoutShare(workout: PastWorkout | null | undefined, username?: string) {
  const [share, setShare] = useState<PastWorkoutShare | null>(null);
  const [isPreparing, setIsPreparing] = useState(false);

  const open = async () => {
    if (!workout || isPreparing) return;
    setIsPreparing(true);
    try {
      const [week, newRecords, photoUri, customExercises] = await Promise.all([
        loadOr(loadWeek(workout), null),
        loadOr(loadRecords(workout), []),
        loadOr(loadPhoto(workout.photoUrl), null),
        loadOr(getCustomExercises(workout.uid), []),
      ]);
      const data = buildWorkoutShareCard({
        name: workout.name,
        durationSeconds: workout.duration,
        displayDate: formatPastWorkoutDate(workout.workoutLocalDisplayDate, workout.workoutLocalDate),
        displayTime: workout.workoutLocalDisplayTime,
        exercises: workout.exercises,
        newRecords,
        week: week ?? undefined,
        username,
        customExercises,
      });
      setShare({ data, photoUri });
    } finally {
      setIsPreparing(false);
    }
  };

  return { share, isPreparing, open, close: () => setShare(null) };
}
