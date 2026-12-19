import { useWorkoutStore } from "@/stores/workout-store";
import type { CrewWorkout } from "@builtmode/shared";
import { useRouter } from "expo-router";

/** Opens the crew's workout in Build Workout, so the member can adjust it before starting. */
export function useStartCrewWorkout(crewId: string) {
  const router = useRouter();
  const setInitialWorkout = useWorkoutStore((state) => state.setInitialWorkout);

  return ({ name, exercises, workoutType, weekId, pickId }: CrewWorkout) => {
    setInitialWorkout({ name, exercises, workoutType, crewWorkout: { crewId, weekId, pickId } });
    // Keeps the Log screen underneath, so going back works as usual.
    router.push("/(protected)/(tabs)/(workout)/buildWorkout", { withAnchor: true });
  };
}
