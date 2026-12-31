import { MUSCLE_GROUPS, type MuscleGroup } from "@/constants/exercises";
import dayjs from "@/lib/dayjs";
import { getWorkoutMuscles } from "@/lib/utils/workoutMuscles";
import type { CustomExercise } from "@/packages/shared/src/schemas/custom-exercise";
import { getWeekId, UserMonthAggregate, UserWeekAggregate } from "@builtmode/shared";
import type { WorkoutType } from "@builtmode/shared/schemas/workout";

export type ProgressRange = "4W" | "12W" | "1Y" | "ALL";

export const PROGRESS_RANGES: { value: ProgressRange; label: string }[] = [
  { value: "4W", label: "4W" },
  { value: "12W", label: "12W" },
  { value: "1Y", label: "1Y" },
  { value: "ALL", label: "All Time" },
];

const RANGE_WEEKS: Record<Exclude<ProgressRange, "ALL">, number> = { "4W": 4, "12W": 12, "1Y": 52 };

/** Ranges longer than this show one consistency bar per month instead of per week. */
const MAX_WEEKLY_BARS = 12;

/**
 * The first week ID in the range, or null for All Time.
 * Week IDs are the Monday of the week as "YYYY-MM-DD", so they sort and compare as strings.
 */
export function getRangeStartWeekId(range: ProgressRange, currentWeekId: string): string | null {
  if (range === "ALL") return null;
  return dayjs(currentWeekId).subtract(RANGE_WEEKS[range] - 1, "week").format("YYYY-MM-DD");
}

/** The moment the range starts, or null for All Time. Weeks reset Monday at 4:00 AM in the user's home timezone. */
export function getRangeStart(range: ProgressRange, timezone: string, now = new Date()): Date | null {
  const startWeekId = getRangeStartWeekId(range, getWeekId(now, timezone));
  return startWeekId ? dayjs.tz(`${startWeekId} 04:00`, timezone).toDate() : null;
}

/** Weeks that count toward adherence: official, not deload, with a target, and already finished. */
function isCountedWeek(week: UserWeekAggregate, currentWeekId: string): boolean {
  return week.isOfficialWeek && !week.isDeloadWeek && week.weeklyTargetDays > 0 && week.weekId !== currentWeekId;
}

export type TrainingSummary = {
  workouts: number;
  activeDays: number;
  /** Percent of target days hit, or null when the range has no finished official weeks yet. */
  adherence: number | null;
};

/**
 * Totals for the selected range.
 * Adherence uses the same math as the Mode Score's adherence: extra days in a week don't count
 * past that week's target, and practice, deload and unfinished weeks are left out.
 */
export function getTrainingSummary({
  weeks,
  months,
  startDateKey,
  endDateKey,
  currentWeekId,
}: {
  weeks: UserWeekAggregate[];
  months: UserMonthAggregate[];
  /** First local date ("YYYY-MM-DD") in the range, or null for All Time. */
  startDateKey: string | null;
  endDateKey: string;
  currentWeekId: string;
}): TrainingSummary {
  let workouts = 0;
  for (const month of months) {
    for (const [dateKey, count] of Object.entries(month.workoutCountByDate ?? {})) {
      if ((!startDateKey || dateKey >= startDateKey) && dateKey <= endDateKey) workouts += count;
    }
  }

  const activeDays = weeks.reduce((total, week) => total + week.activeDaysThisWeek, 0);

  const counted = weeks.filter((week) => isCountedWeek(week, currentWeekId));
  const completedDays = counted.reduce((total, week) => total + Math.min(week.activeDaysThisWeek, week.weeklyTargetDays), 0);
  const targetDays = counted.reduce((total, week) => total + week.weeklyTargetDays, 0);
  const adherence = targetDays === 0 ? null : Math.round((completedDays / targetDays) * 100);

  return { workouts, activeDays, adherence };
}

export type ModeScorePoint = {
  weekId: string;
  value: number;
  /** The unfinished current week, drawn differently from finalized weeks. */
  isCurrent: boolean;
};

export type ModeScoreTrend = {
  points: ModeScorePoint[];
  /** The score shown large, the same live score Home shows. */
  latest: number | null;
  /** Latest minus the first point in the range, or null with fewer than 2 points. */
  change: number | null;
};

/**
 * One point per week that has a score. Finished weeks use the score saved when the week closed.
 * The current week uses the live score, so the line ends at the number Home shows.
 */
export function getModeScoreTrend(
  weeks: UserWeekAggregate[],
  currentWeekId: string,
  liveScore: number | null | undefined,
): ModeScoreTrend {
  const points: ModeScorePoint[] = [];
  for (const week of weeks) {
    const isCurrent = week.weekId === currentWeekId;
    const value = isCurrent ? (liveScore ?? week.modeScore) : week.modeScore;
    if (value != null) points.push({ weekId: week.weekId, value, isCurrent });
  }

  const latest = liveScore ?? points[points.length - 1]?.value ?? null;
  const change = points.length >= 2 && latest != null ? latest - points[0].value : null;
  return { points, latest, change };
}

export type ConsistencyStatus = "met" | "missed" | "deload" | "practice";

export type ConsistencyBar = {
  key: string;
  label: string;
  /** Bar height: active days for a week, or the share of weeks met (0 to 1) for a month. */
  value: number;
  /** That week's own target. Null for monthly bars. */
  target: number | null;
  status: ConsistencyStatus;
  isCurrent: boolean;
  /** Shown when the bar is tapped and read by screen readers, e.g. "Week of Sep 14 · 3 of 4 days". */
  detail: string;
};

export type ConsistencyChart = { unit: "week" | "month"; bars: ConsistencyBar[] };

function getWeekStatus(week: UserWeekAggregate): ConsistencyStatus {
  if (!week.isOfficialWeek) return "practice";
  if (week.isDeloadWeek) return "deload";
  return week.metTargetThisWeek ? "met" : "missed";
}

function getWeeklyBar(week: UserWeekAggregate, currentWeekId: string): ConsistencyBar {
  const status = getWeekStatus(week);
  const isCurrent = week.weekId === currentWeekId;
  const notes = [status === "practice" && "Practice week", status === "deload" && "Deload week", isCurrent && "This week"];
  return {
    key: week.weekId,
    label: dayjs(week.weekId).format("M/D"),
    value: week.activeDaysThisWeek,
    target: week.weeklyTargetDays,
    status,
    isCurrent,
    detail: [
      `Week of ${dayjs(week.weekId).format("MMM D")}`,
      `${week.activeDaysThisWeek} of ${week.weeklyTargetDays} days`,
      ...notes.filter(Boolean),
    ].join(" · "),
  };
}

/** One bar per month: the share of that month's finished official weeks where the target was met. */
function getMonthlyBars(weeks: UserWeekAggregate[], currentWeekId: string): ConsistencyBar[] {
  const weeksByMonth = new Map<string, UserWeekAggregate[]>();
  for (const week of weeks) {
    // A week belongs to the month its Monday falls in.
    const monthId = week.weekId.slice(0, 7);
    weeksByMonth.set(monthId, [...(weeksByMonth.get(monthId) ?? []), week]);
  }

  return [...weeksByMonth].map(([monthId, monthWeeks]) => {
    const counted = monthWeeks.filter((week) => isCountedWeek(week, currentWeekId));
    const metWeeks = counted.filter((week) => week.metTargetThisWeek).length;
    const isCurrent = monthWeeks.some((week) => week.weekId === currentWeekId);
    const monthName = dayjs(`${monthId}-01`).format("MMM YYYY");

    if (!counted.length) {
      // Nothing to score yet: only practice or deload weeks, or just the unfinished current week.
      const hasPractice = monthWeeks.some((week) => !week.isOfficialWeek);
      const hasDeload = monthWeeks.some((week) => week.isDeloadWeek);
      return {
        key: monthId,
        label: dayjs(`${monthId}-01`).format("MMM"),
        value: 0,
        target: null,
        status: hasPractice ? "practice" : hasDeload ? "deload" : "met",
        isCurrent,
        detail: `${monthName} · No finished weeks to count`,
      };
    }

    return {
      key: monthId,
      label: dayjs(`${monthId}-01`).format("MMM"),
      value: metWeeks / counted.length,
      target: null,
      status: "met",
      isCurrent,
      detail: `${monthName} · Target met ${metWeeks} of ${counted.length} weeks`,
    };
  });
}

/** Weekly bars for short ranges; monthly bars once there are too many weeks to fit on screen. */
export function getConsistencyChart(weeks: UserWeekAggregate[], currentWeekId: string): ConsistencyChart {
  if (weeks.length <= MAX_WEEKLY_BARS) {
    return { unit: "week", bars: weeks.map((week) => getWeeklyBar(week, currentWeekId)) };
  }
  return { unit: "month", bars: getMonthlyBars(weeks, currentWeekId) };
}

/** e.g. "Sep 14 – Dec 11, 2026". */
export function formatRangeLabel(startDateKey: string, endDateKey: string): string {
  const start = dayjs(startDateKey);
  const end = dayjs(endDateKey);
  const startFormat = start.year() === end.year() ? "MMM D" : "MMM D, YYYY";
  return `${start.format(startFormat)} – ${end.format("MMM D, YYYY")}`;
}

export const WORKOUT_TYPE_LABELS: Record<WorkoutType, string> = {
  strength: "Strength",
  conditioning: "Conditioning",
  mixed: "Mixed",
  skill: "Skill",
  recovery: "Recovery",
  cardio: "Cardio",
  other: "Other",
};

export type TrainingBreakdownRow = { type: WorkoutType; label: string; count: number; percent: number };

/** Workout types the user did in the range, most common first. Types with no workouts are left out. */
export function getTrainingBreakdown(counts: Record<WorkoutType, number>): {
  total: number;
  rows: TrainingBreakdownRow[];
} {
  const entries = (Object.entries(counts) as [WorkoutType, number][]).filter(([, count]) => count > 0);
  const total = entries.reduce((sum, [, count]) => sum + count, 0);
  const rows = entries
    .map(([type, count]) => ({ type, label: WORKOUT_TYPE_LABELS[type], count, percent: Math.round((count / total) * 100) }))
    .sort((a, b) => b.count - a.count);
  return { total, rows };
}

export type MuscleWorkoutCount = { muscle: MuscleGroup; workoutCount: number };

/**
 * How many workouts trained each muscle as a main muscle, most first. A workout counts once per
 * muscle, however many sets or exercises trained it. Untrained muscles are left out.
 */
export function getMuscleWorkoutCounts(
  workouts: { exerciseId: string | null; setCount: number }[][],
  customExercises: CustomExercise[],
): MuscleWorkoutCount[] {
  const counts = new Map<MuscleGroup, number>();
  for (const exercises of workouts) {
    getWorkoutMuscles(exercises, customExercises)?.main.forEach(({ muscle }) =>
      counts.set(muscle, (counts.get(muscle) ?? 0) + 1));
  }
  // Starting from MUSCLE_GROUPS keeps ties in the same order every time.
  return MUSCLE_GROUPS.filter((muscle) => counts.has(muscle))
    .map((muscle) => ({ muscle, workoutCount: counts.get(muscle)! }))
    .sort((a, b) => b.workoutCount - a.workoutCount);
}
