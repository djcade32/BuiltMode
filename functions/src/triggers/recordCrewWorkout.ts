import { onDocumentCreated } from "firebase-functions/v2/firestore";
import { recordCrewWorkoutCompletion } from "../services/crewWorkout.js";
import type { Workout } from "../types/workout.js";

/** Runs after a workout is saved, so a problem with the crew can never stop the workout from saving. */
export const recordCrewWorkout = onDocumentCreated({
  document: "workouts/{sessionId}", region: "us-central1", retry: true,
}, async (event) => {
  const workout = event.data?.data() as Workout | undefined;
  if (workout?.crewWorkout) await recordCrewWorkoutCompletion(workout);
});
