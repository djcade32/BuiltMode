import type { LastSet } from "@/lib/utils/lastSession";
import type { Exercise, ExerciseSet, RepRange } from "@/packages/shared/src/types/workout";

/** "8–12", or "5" when both ends are the same. */
export function formatRepRange({ min, max }: RepRange): string {
  return min === max ? `${min}` : `${min}–${max}`;
}

/** Adds or removes an exercise's range. Its sets keep the low end, which older app versions show. */
export function withRepRange(exercise: Exercise, repRange: RepRange | undefined): Exercise {
  if (!repRange) {
    const { repRange: _repRange, ...rest } = exercise;
    return rest;
  }
  return { ...exercise, repRange, sets: exercise.sets.map((set) => ({ ...set, reps: repRange.min })) };
}

/** Clears the planned reps of an exercise with a range, so today's sets can start from last time's. */
export function clearPlannedReps(exercise: Exercise): Exercise {
  if (!exercise.repRange) return exercise;
  return { ...exercise, sets: exercise.sets.map(({ reps: _reps, ...set }) => set) };
}

/**
 * Fills in last time's reps on sets that have none yet. Returns the same exercise when nothing changes,
 * so it never replaces reps the user typed or already completed.
 */
export function fillLastReps(exercise: Exercise, lastSets: (LastSet | null)[]): Exercise {
  if (!exercise.repRange) return exercise;

  let hasChanged = false;
  const sets = exercise.sets.map((set, index) => {
    const lastReps = lastSets[index]?.values?.reps;
    if (set.reps !== undefined || !lastReps) return set;
    hasChanged = true;
    return { ...set, reps: lastReps };
  });
  return hasChanged ? { ...exercise, sets } : exercise;
}

/** The set as the user sees it: with no reps yet, it shows the low end of the exercise's range. */
export function withShownReps(exercise: Exercise, set: ExerciseSet): ExerciseSet {
  if (!exercise.repRange || set.reps !== undefined) return set;
  return { ...set, reps: exercise.repRange.min };
}

/**
 * Adds, changes, or removes the range during a workout. Completed sets and reps already entered stay as they are.
 * Empty sets lose their reps, so they start again from last time's or the new low end.
 */
export function changeRepRangeInWorkout(
  exercise: Exercise,
  repRange: RepRange | undefined,
  completedSetIds: string[],
): Exercise {
  const sets = exercise.sets.map((set) => {
    // A completed set with no reps showed 0, so save that before it could show the range's low end.
    if (completedSetIds.includes(set.id)) return { ...set, reps: set.reps ?? 0 };
    if (!repRange) return withShownReps(exercise, set);
    if (set.reps) return set;
    const { reps: _reps, ...emptySet } = set;
    return emptySet;
  });
  const { repRange: _repRange, ...rest } = exercise;
  return { ...rest, sets, ...(repRange && { repRange }) };
}
