import type { ShareCardWeek } from "@/lib/utils/buildWorkoutShareCard";
import type { ExerciseRecordHistoryEntry } from "@/packages/shared/src/schemas/exerciseStats";
import type { UserWeekAggregate } from "@/packages/shared/src/types/user";
import type { Exercise, NewExerciseRecord } from "@/packages/shared/src/types/workout";
import { getExerciseId } from "@builtmode/shared";

/**
 * The week as it stood on the workout's day, not how it ended up. Null when it isn't known,
 * so the card leaves it out.
 *
 * `activeDateKeys` are the days that week with a workout, as YYYY-MM-DD.
 */
export function getWeekAtWorkout(
  week: UserWeekAggregate | null,
  activeDateKeys: string[],
  workoutDateKey: string,
): ShareCardWeek | null {
  if (!week) return null;
  if (!week.isOfficialWeek) return { kind: "practice" };

  const activeDays = activeDateKeys.filter((dateKey) => dateKey <= workoutDateKey).length;
  if (!activeDays) return null;

  const targetMet = activeDays >= week.weeklyTargetDays;
  return {
    kind: "official",
    activeDays,
    targetDays: week.weeklyTargetDays,
    // The saved streak changes when the target is met or missed, so it's only right once it's met.
    streakWeeks: targetMet ? week.streakWeeks : 0,
    weekId: week.weekId,
  };
}

/** Whether the workout beat an earlier PR. An exercise's first-ever record isn't a PR. */
function beatRecord(sessionId: string, history: ExerciseRecordHistoryEntry[]): boolean {
  return history.some((entry, index) =>
    entry.sessionId === sessionId
    && history.slice(0, index).some((earlier) => earlier.recordType === entry.recordType));
}

/** The exercises that get a PR badge. Each history must be oldest first. */
export function getPastWorkoutRecords(
  sessionId: string,
  exercises: Exercise[],
  historyByExerciseId: Map<string, ExerciseRecordHistoryEntry[]>,
): Pick<NewExerciseRecord, "exerciseId" | "name">[] {
  return exercises.flatMap((exercise) => {
    const exerciseId = getExerciseId(exercise);
    const history = exerciseId ? historyByExerciseId.get(exerciseId) : undefined;
    return exerciseId && history && beatRecord(sessionId, history) ? [{ exerciseId, name: exercise.name }] : [];
  });
}

/** Adds the year to "Thursday, Dec 10" when the workout wasn't this year. */
export function formatPastWorkoutDate(displayDate?: string, localDate?: string, today = new Date()) {
  const year = localDate?.slice(0, 4);
  return displayDate && year && year !== String(today.getFullYear()) ? `${displayDate}, ${year}` : displayDate;
}
