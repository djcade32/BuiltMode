import dayjs from "@/lib/dayjs";
import { buildWorkoutActivity } from "@/lib/utils/workoutActivity";
import type { User, UserStats, UserWeekAggregate } from "@/packages/shared/src";
import type { firestoreTimestamp, firestoreTimestampV2 } from "@/packages/shared/src/types/firestore";
import { getWeekId } from "@builtmode/shared";

/** Widgets are scheduled this far ahead, then ask the user to open the app. */
const DAYS_AHEAD = 14;
const WEEK_RESET_HOUR = 4;

/**
 * Everything the Home Screen widgets draw.
 * iOS saves this in a format that can't hold null, so every field always has a value.
 */
export type HomeWidgetState = {
  /** "empty" asks the user to open the app. */
  status: "empty" | "active" | "met" | "deload" | "practice";
  title: string;
  activeDays: number;
  targetDays: number;
  /** The line under the bars, such as "2 to go, 3 days left". */
  detail: string;
  streakWeeks: number;
  /** One character per calendar cell: "1" trained, "0" not trained, "-" blank. */
  calendarCells: string;
  /** The day of the month for each calendar cell, or 0 for a blank cell. */
  calendarDays: number[];
  todayCell: number;
};

export type HomeWidgetEntry = { date: Date; props: HomeWidgetState };

export type HomeWidgetData = {
  user: User;
  /** The current week's aggregate, or null before the server creates it. */
  week: Pick<UserWeekAggregate, "activeDaysThisWeek" | "metTargetThisWeek" | "isDeloadWeek"> | null;
  stats: Pick<UserStats, "currentWeekStreak"> | null;
  workoutCountByDate: Record<string, number>;
};

type Week = {
  weekId: string;
  isOfficial: boolean;
  activeDays: number;
  targetDays: number;
  isTargetMet: boolean;
  isDeload: boolean;
  streakWeeks: number;
};

export const EMPTY_WIDGET_STATE: HomeWidgetState = {
  status: "empty",
  title: "BUILTMODE",
  activeDays: 0,
  targetDays: 0,
  detail: "Open BuiltMode to see your week",
  streakWeeks: 0,
  calendarCells: "",
  calendarDays: [],
  todayCell: -1,
};

/**
 * What the widgets show now and after every midnight and Monday 4 AM reset ahead.
 * iOS switches between the entries by itself, so the app doesn't need to be open.
 */
export function buildHomeWidgetTimeline(data: HomeWidgetData, now: Date): HomeWidgetEntry[] {
  const timezone = data.user.homeTimezone;
  let week = getCurrentWeek(data, now);

  const entries = [now, ...getChangeTimes(now, timezone)].map((date) => {
    // Compared with the exact reset time because getWeekId runs an hour late on the Monday after clocks go forward.
    const nextWeek = getNextWeek(week, data.user);
    if (date >= getResetTime(nextWeek.weekId, timezone)) week = nextWeek;
    return { date, props: buildState(week, date, data) };
  });

  const lastDay = dayjs(now).tz(timezone).add(DAYS_AHEAD, "day").format("YYYY-MM-DD");
  return [...entries, { date: dayjs.tz(`${lastDay}T00:00:00`, timezone).toDate(), props: EMPTY_WIDGET_STATE }];
}

/** Every midnight and Monday 4 AM reset after `now`, oldest first. */
function getChangeTimes(now: Date, timezone: string): Date[] {
  const today = dayjs(now).tz(timezone).format("YYYY-MM-DD");
  const times: Date[] = [];
  for (let offset = 0; offset < DAYS_AHEAD; offset++) {
    const day = dayjs.utc(today).add(offset, "day");
    const date = day.format("YYYY-MM-DD");
    times.push(dayjs.tz(`${date}T00:00:00`, timezone).toDate());
    if (day.isoWeekday() === 1) {
      times.push(getResetTime(date, timezone));
    }
  }
  return times.filter((time) => time > now);
}

/** Monday 4 AM in the user's timezone, when the week starts. */
function getResetTime(weekId: string, timezone: string): Date {
  return dayjs.tz(`${weekId}T0${WEEK_RESET_HOUR}:00:00`, timezone).toDate();
}

function getCurrentWeek({ user, week, stats }: HomeWidgetData, now: Date): Week {
  const weekId = getWeekId(now, user.homeTimezone);
  return {
    weekId,
    isOfficial: user.officialWeekStatus !== "practice",
    activeDays: week?.activeDaysThisWeek ?? 0,
    targetDays: user.weeklyTargetDays,
    isTargetMet: week?.metTargetThisWeek ?? false,
    isDeload: week?.isDeloadWeek ?? false,
    streakWeeks: stats?.currentWeekStreak ?? 0,
  };
}

/** The following week with no workouts yet. Mirrors the server: a missed week ends the streak, a deload doesn't. */
function getNextWeek(week: Week, user: User): Week {
  const weekId = dayjs.utc(week.weekId).add(7, "day").format("YYYY-MM-DD");
  const targetChangeWeekId = getStartWeekId(user.pendingWeeklyTargetStartsAt, user.homeTimezone);
  const isTargetChanged = !!targetChangeWeekId && targetChangeWeekId <= weekId;
  return {
    weekId,
    isOfficial: weekId >= user.officialStartWeekId,
    activeDays: 0,
    targetDays: (isTargetChanged && user.pendingWeeklyTargetDays) || week.targetDays,
    isTargetMet: false,
    isDeload: getStartWeekId(user.pendingDeloadWeekStartsAt, user.homeTimezone) === weekId,
    streakWeeks: week.isTargetMet || week.isDeload ? week.streakWeeks : 0,
  };
}

function getStartWeekId(
  startsAt: firestoreTimestamp | firestoreTimestampV2 | null | undefined,
  timezone: string,
): string | null {
  if (!startsAt) return null;
  const seconds = "_seconds" in startsAt ? startsAt._seconds : startsAt.seconds;
  // The server saves the Monday reset itself, so its local date is the week's ID.
  return dayjs(seconds * 1000).tz(timezone).format("YYYY-MM-DD");
}

function buildState(week: Week, date: Date, { user, workoutCountByDate }: HomeWidgetData): HomeWidgetState {
  const today = dayjs(date).tz(user.homeTimezone).format("YYYY-MM-DD");
  const { cells } = buildWorkoutActivity(today, workoutCountByDate);
  const hasTrainedToday = (workoutCountByDate[today] ?? 0) > 0;

  return {
    ...getWeekText(week, getDaysLeft(week.weekId, today, hasTrainedToday)),
    activeDays: week.activeDays,
    targetDays: week.targetDays,
    streakWeeks: week.isOfficial ? week.streakWeeks : 0,
    calendarCells: cells.map((cell) => (cell ? (cell.trained ? "1" : "0") : "-")).join(""),
    calendarDays: cells.map((cell) => cell?.day ?? 0),
    todayCell: cells.findIndex((cell) => cell?.isToday),
  };
}

/** Days this week that can still add an active day. Today stops counting once the user has trained. */
function getDaysLeft(weekId: string, today: string, hasTrainedToday: boolean): number {
  const sunday = dayjs.utc(weekId).add(6, "day");
  // Monday before 4 AM still belongs to the week that is ending.
  const daysIncludingToday = Math.max(1, sunday.diff(dayjs.utc(today), "day") + 1);
  return hasTrainedToday ? daysIncludingToday - 1 : daysIncludingToday;
}

function getWeekText(week: Week, daysLeft: number): Pick<HomeWidgetState, "status" | "title" | "detail"> {
  if (!week.isOfficial) return { status: "practice", title: "PRACTICE WEEK", detail: "Official start Monday" };
  if (week.isDeload) return { status: "deload", title: "DELOAD WEEK", detail: "Streak protected" };
  if (week.isTargetMet) return { status: "met", title: "THIS WEEK", detail: "Target met" };

  const daysNeeded = Math.max(0, week.targetDays - week.activeDays);
  // Counting down to a target that can no longer be reached doesn't help anyone.
  const detail =
    daysNeeded > daysLeft
      ? "New week starts Monday"
      : `${daysNeeded} to go, ${daysLeft} ${daysLeft === 1 ? "day" : "days"} left`;
  return { status: "active", title: "THIS WEEK", detail };
}
