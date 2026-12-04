import type { Exercise } from "@/packages/shared/src/types/workout";

export type WorkoutProgressSnapshot = Record<string, {
  sets: readonly unknown[];
  completed: boolean;
}> | null | undefined;

/** Set IDs, rather than counts, keep selection correct after edits or restored progress. */
export function getCurrentSetIndex(exercise: Exercise | undefined, progress: WorkoutProgressSnapshot): number {
  if (!exercise || progress?.[exercise.id]?.completed) return -1;
  // Live Activity snapshots expose unknown entries; only records with string IDs count.
  const completedIds = new Set((progress?.[exercise.id]?.sets ?? []).flatMap((set) =>
    set !== null && typeof set === "object" && "id" in set && typeof set.id === "string" ? [set.id] : []));
  return exercise.sets.findIndex((set) => !completedIds.has(set.id));
}

/** Called after completion. Manual selection remains independent of automatic progression. */
export function getNextExerciseIndex(
  exercises: readonly Exercise[], progress: WorkoutProgressSnapshot, currentIndex: number,
): number | null {
  const current = exercises[currentIndex];
  if (!current) return null;

  const nextInBlock = (index: number): number | null => {
    const exercise = exercises[index];
    if (!exercise.supersetId) return getCurrentSetIndex(exercise, progress) >= 0 ? index : null;

    // The lowest unfinished set number wins; array order breaks ties (A1 before A2).
    let nextIndex: number | null = null;
    let nextSetIndex = Infinity;
    exercises.forEach((member, memberIndex) => {
      if (member.supersetId !== exercise.supersetId) return;
      const setIndex = getCurrentSetIndex(member, progress);
      if (setIndex >= 0 && setIndex < nextSetIndex) {
        nextIndex = memberIndex;
        nextSetIndex = setIndex;
      }
    });
    return nextIndex;
  };

  const withinBlock = nextInBlock(currentIndex);
  if (withinBlock !== null) return withinBlock;
  for (let offset = 1; offset < exercises.length; offset += 1) {
    const next = nextInBlock((currentIndex + offset) % exercises.length);
    if (next !== null) return next;
  }
  return null;
}

/** Preview the same transition completion will make, without changing progress. */
export function getUpcomingExerciseIndex(
  exercises: readonly Exercise[], progress: WorkoutProgressSnapshot, currentIndex: number,
): number | null {
  const current = exercises[currentIndex];
  const setIndex = getCurrentSetIndex(current, progress);
  if (!current || setIndex < 0) return getNextExerciseIndex(exercises, progress, currentIndex);
  return getNextExerciseIndex(exercises, {
    ...progress,
    [current.id]: {
      sets: [...(progress?.[current.id]?.sets ?? []), current.sets[setIndex]],
      completed: false,
    },
  }, currentIndex);
}
