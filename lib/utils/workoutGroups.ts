import type { Exercise } from "@/packages/shared/src/types/workout";

export type WorkoutGroup =
  | { id: string; kind: "exercise"; exercises: [Exercise] }
  | { id: string; kind: "superset"; supersetId: string; label: string; exercises: [Exercise, Exercise] };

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
  for (let index = 0; index < exercises.length; index += 1) {
    const exercise = exercises[index];
    const partner = exercises[index + 1];
    if (exercise.supersetId && partner?.supersetId === exercise.supersetId) {
      groups.push({ id: `superset:${exercise.supersetId}`, kind: "superset", supersetId: exercise.supersetId,
        label: groupLabel(supersetIndex++), exercises: [exercise, partner] });
      index += 1;
    } else {
      groups.push({ id: `exercise:${exercise.id}`, kind: "exercise", exercises: [exercise] });
    }
  }
  return groups;
}

export function flattenWorkoutGroups(groups: readonly WorkoutGroup[]): Exercise[] {
  return groups.flatMap((group) => group.exercises);
}
