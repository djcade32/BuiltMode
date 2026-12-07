import type { Exercise } from "@/packages/shared/src/types/workout";

export function formatRestDuration(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/** A member's menu edits its entire superset; standalone settings remain intact. */
export function configureRestTimer(
  exercises: readonly Exercise[], exerciseId: string, seconds: number | undefined,
): Exercise[] {
  if (seconds !== undefined && (!Number.isSafeInteger(seconds) || seconds <= 0)) {
    throw new Error("Rest duration must be a positive whole number of seconds.");
  }
  const target = exercises.find((exercise) => exercise.id === exerciseId);
  if (!target) return [...exercises];
  const field = target.supersetId ? "supersetRestSeconds" : "restSeconds";
  return exercises.map((exercise) => {
    const matches = target.supersetId
      ? exercise.supersetId === target.supersetId : exercise.id === target.id;
    if (!matches) return exercise;
    const updated = { ...exercise };
    if (seconds === undefined) delete updated[field];
    else updated[field] = seconds;
    return updated;
  });
}
