import type { Workout } from "@/functions/src/types/workout";
import dayjs from "@/lib/dayjs";
import { getWorkoutsByDate } from "@/services/workout-service";
import { useUserStore } from "@/stores/user-store";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { Alert } from "react-native";

type SheetDay = { title: string; workouts: Workout[] };

/**
 * Opens what the user did on a calendar day: the workout itself when there was only one,
 * or a sheet to choose from when there were more.
 */
export function useOpenWorkoutDay() {
  const router = useRouter();
  const uid = useUserStore((state) => state.user?.uid);
  const [loadingDate, setLoadingDate] = useState<string | null>(null);
  const [sheetDay, setSheetDay] = useState<SheetDay | null>(null);
  // The lookup in progress. A ref, so a second tap or leaving the screen is seen right away.
  const activeRequest = useRef<symbol | null>(null);

  // Leaving the screen drops the request, so nothing opens on top of the next screen.
  useFocusEffect(
    useCallback(
      () => () => {
        activeRequest.current = null;
        setLoadingDate(null);
      },
      [],
    ),
  );

  const openWorkout = (workout: Workout) =>
    router.push(`/(protected)/(workoutHistoryDetails)/${workout.sessionId}`);

  const openDay = async (date: string) => {
    if (!uid || activeRequest.current) return;
    const request = Symbol(date);
    activeRequest.current = request;
    setLoadingDate(date);

    // A failed lookup is treated like an empty one: the calendar says this day has a workout.
    const workouts = await getWorkoutsByDate(uid, date).catch(() => []);
    if (activeRequest.current !== request) return;
    activeRequest.current = null;
    setLoadingDate(null);

    if (!workouts.length) {
      Alert.alert("Unable to load workouts", "Please check your connection and try again.");
    } else if (workouts.length === 1) {
      openWorkout(workouts[0]);
    } else {
      setSheetDay({ title: dayjs.utc(date).format("dddd, MMMM D"), workouts });
    }
  };

  return { openDay, openWorkout, loadingDate, sheetDay, closeSheet: () => setSheetDay(null) };
}
