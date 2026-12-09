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

export type WorkoutTimer = {
  id: string;
  revision: number;
  workoutId: string;
  kind: "manual" | "rest";
  label: string;
  endsAtMs: number | null;
  pausedSeconds: number;
  /** Full length including adjustments, for progress bars. Missing on timers saved by older versions. */
  totalSeconds?: number;
  exerciseId?: string;
  supersetId?: string;
  notificationId?: string | null;
};

export function getTimerRemainingSeconds(timer: WorkoutTimer | null, nowMs = Date.now()): number {
  if (!timer) return 0;
  return timer.endsAtMs === null ? timer.pausedSeconds : Math.max(0, Math.ceil((timer.endsAtMs - nowMs) / 1000));
}

type WorkoutProgress = Record<string, { sets: { id: string }[]; completed: boolean }>;

/** True when the exercise, or every member of its superset, has all of its sets done. */
export function isExerciseFinished(exercises: readonly Exercise[], exerciseId: string, progress: WorkoutProgress): boolean {
  const exercise = exercises.find((item) => item.id === exerciseId);
  if (!exercise) return false;
  const group = exercise.supersetId ? exercises.filter((item) => item.supersetId === exercise.supersetId) : [exercise];
  return group.every((member) => progress[member.id]?.completed === true);
}

/** Called only after a newly completed set has been recorded. */
export function getAutomaticRestSeconds(
  exercises: readonly Exercise[], exerciseId: string, setId: string, progress: WorkoutProgress,
): number | undefined {
  const exercise = exercises.find((item) => item.id === exerciseId);
  if (!exercise) return undefined;
  // No rest after the last set: the next exercise starts when the user is ready.
  if (isExerciseFinished(exercises, exerciseId, progress)) return undefined;
  if (!exercise.supersetId) return exercise.restSeconds;
  const roundIndex = exercise.sets.findIndex((set) => set.id === setId);
  const members = exercises.filter((item) => item.supersetId === exercise.supersetId);
  const roundComplete = roundIndex >= 0 && members.length === 2 && members.every((member) =>
    progress[member.id]?.sets.some((set) => set.id === member.sets[roundIndex]?.id));
  return roundComplete ? exercise.supersetRestSeconds : undefined;
}
