import { onDocumentCreated } from "firebase-functions/v2/firestore";
import { recordPledgeDays } from "../services/crewPledges.js";
import type { Workout } from "../types/workout.js";

/** Runs after a workout is saved, so a problem with a pledge can never stop the workout from saving. */
export const recordPledgeDay = onDocumentCreated({
  document: "workouts/{sessionId}", region: "us-central1", retry: true,
}, async (event) => {
  const workout = event.data?.data() as Workout | undefined;
  if (workout) await recordPledgeDays(workout);
});
