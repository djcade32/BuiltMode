import type { Exercise } from "@/packages/shared/src/types/workout";

export type WorkoutGroup =
  | { id: string; kind: "exercise"; exercises: [Exercise] }
  | { id: string; kind: "superset"; supersetId: string; label: string; exercises: Exercise[] };

function groupLabel(index: number): string {
  let label = "";
  for (let value = index + 1; value > 0; value = Math.floor((value - 1) / 26)) {
    label = String.fromCharCode(65 + (value - 1) % 26) + label;
  }
  return label;
}

/** Display groups are derived; the stored exercise array remains the source of truth. */
export function getWorkoutGroups(exercises: readonly Exercise[]): WorkoutGroup[] {
  const groups: WorkoutGroup[] = [];
  let supersetIndex = 0;
  let index = 0;
  while (index < exercises.length) {
    const exercise = exercises[index];
    const { supersetId } = exercise;
    let end = index + 1;
    while (supersetId && exercises[end]?.supersetId === supersetId) end += 1;

    if (supersetId && end - index > 1) {
      groups.push({ id: `superset:${supersetId}`, kind: "superset", supersetId,
        label: groupLabel(supersetIndex++), exercises: exercises.slice(index, end) });
    } else {
      groups.push({ id: `exercise:${exercise.id}`, kind: "exercise", exercises: [exercise] });
    }
    index = end;
  }
  return groups;
}

export function flattenWorkoutGroups(groups: readonly WorkoutGroup[]): Exercise[] {
  return groups.flatMap((group) => group.exercises);
}
