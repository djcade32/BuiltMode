import type { Crew, CrewWorkout, CrewWorkoutCompletion, CrewWorkoutDoc } from "@builtmode/shared/types/crew";
import type { Exercise } from "@builtmode/shared/types/workout";
import { db } from "../lib/firebaseAdmin.js";
import type { Workout } from "../types/workout.js";

export const crewWorkoutRef = (crewId: string, weekId: string) => db.doc(`crews/${crewId}/workouts/${weekId}`);

/**
 * The template's exercises without the owner's notes and weights. Each member enters
 * their own weights, so nobody logs the owner's numbers as their own records.
 */
export function copyExercisesForCrew(exercises: Exercise[]): Exercise[] {
  return exercises.map((exercise) => {
    const copy = { ...exercise, sets: exercise.sets.map((set) => {
      const copiedSet = { ...set };
      delete copiedSet.weight;
      return copiedSet;
    }) };
    delete copy.notes;
    return copy;
  });
}

/** The crew's workout for the week as the app shows it, or null when none was picked. */
export async function getCrewWorkout(crew: Crew, weekId: string): Promise<CrewWorkout | null> {
  const workout = (await crewWorkoutRef(crew.crewId, weekId).get()).data() as CrewWorkoutDoc | undefined;
  if (!workout) return null;
  const { pickId, pickedByUid, name, workoutType, exercises, completions } = workout;
  return {
    weekId, pickId, pickedByUid, name, workoutType, exercises,
    // Only people still in the crew are shown, in the order they finished.
    completions: Object.values(completions)
      .filter((completion) => crew.memberUids.includes(completion.uid))
      .sort((a, b) => a.completedAtMs - b.completedAtMs),
    isLocked: Object.keys(completions).length > 0,
  };
}

/** Marks a member done when the workout they saved was started from the crew's workout. */
export async function recordCrewWorkoutCompletion(workout: Workout): Promise<void> {
  const link = workout.crewWorkout;
  // The week must match too, so a workout finished after the week ended isn't counted.
  if (!link || link.weekId !== workout.weekId) return;

  await db.runTransaction(async (tx) => {
    const ref = crewWorkoutRef(link.crewId, link.weekId);
    const crew = (await tx.get(db.doc(`crews/${link.crewId}`))).data() as Crew | undefined;
    const crewWorkout = (await tx.get(ref)).data() as CrewWorkoutDoc | undefined;
    if (!crew?.memberUids.includes(workout.uid) || !crewWorkout) return;
    // Not counted if the owner swapped the workout meanwhile. Doing it twice keeps the first one.
    if (crewWorkout.pickId !== link.pickId || crewWorkout.completions[workout.uid]) return;

    const completion: CrewWorkoutCompletion = {
      uid: workout.uid, sessionId: workout.sessionId, completedAtMs: workout.completedAt.toMillis(),
    };
    tx.update(ref, { completions: { ...crewWorkout.completions, [workout.uid]: completion } });
  });
}
