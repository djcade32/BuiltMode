import dayjs from "@/lib/dayjs";
import { formatRecordGain, formatRecordValue, getRecordUnit, getRecordValue } from "@/lib/utils/exerciseRecordDisplay";
import type { ExerciseRecord } from "@builtmode/shared/schemas/exerciseStats";
import { getWeekId } from "@builtmode/shared";
import type { RecapGain, RecapWeek, YearRecap } from "@builtmode/shared/schemas/yearRecap";

export const RECAP_YEAR = 2026;
/** The last day Home offers the recap. */
const LAST_DAY = "2027-01-31";
/** With fewer weeks than this, the recap is one screen instead of a story. */
export const MIN_STORY_WEEKS = 8;

/** Home offers the recap from the reset that closes the year's last week until the end of January. */
export function isRecapSeason(now: Date, homeTimezone: string): boolean {
  const isYearClosed = getWeekId(now, homeTimezone) > `${RECAP_YEAR}-12-31`;
  return isYearClosed && dayjs(now).tz(homeTimezone).format("YYYY-MM-DD") <= LAST_DAY;
}

/** Weeks that had a target to hit. Deload weeks don't. */
export const getCountedWeeks = (weeks: RecapWeek[]) => weeks.filter((week) => week.result !== "deload");
export const getWeeksMet = (weeks: RecapWeek[]) => weeks.filter((week) => week.result === "met").length;

export const isNewerUser = (recap: YearRecap) => getCountedWeeks(recap.weeks).length < MIN_STORY_WEEKS;

export type RecapSlide =
  | "cover" | "standard" | "activeDays" | "streak" | "comebacks" | "training" | "records" | "closing";

/** The story's screens in order, without the ones that have nothing to say. */
export function getRecapSlides(recap: YearRecap): RecapSlide[] {
  const hasComebackStory = recap.comebacks.length > 0 || recap.slips === 0;
  return [
    "cover",
    "standard",
    "activeDays",
    ...((recap.bestStreak?.weeks ?? 0) >= 2 ? ["streak" as const] : []),
    ...(hasComebackStory ? ["comebacks" as const] : []),
    ...(recap.topExercise ? ["training" as const] : []),
    ...(recap.recordCount > 0 ? ["records" as const] : []),
    "closing",
  ];
}

/** The weeks inside the best streak, including deload weeks that paused it. */
export function getStreakWeeks({ weeks, bestStreak }: YearRecap): RecapWeek[] {
  if (!bestStreak) return [];
  return weeks.filter(({ weekId }) => weekId >= bestStreak.startWeekId && weekId <= bestStreak.endWeekId);
}

/** "1 day", "2 days". */
export const pluralize = (count: number, singular: string, plural = `${singular}s`) =>
  `${count.toLocaleString("en-US")} ${count === 1 ? singular : plural}`;

/** "October 17" */
export const formatRecapDate = (dateKey: string) => dayjs(dateKey).format("MMMM D");
export const formatMonth = (month: number) => dayjs(`${RECAP_YEAR}-${String(month).padStart(2, "0")}-01`).format("MMMM");
export const formatWeekday = (weekday: number) => dayjs().day(weekday).format("dddd");

/** "Jul 27 to Nov 8". The last week ends on its Sunday. */
export function formatStreakDates({ startWeekId, endWeekId }: NonNullable<YearRecap["bestStreak"]>): string {
  return `${formatRecapDate(startWeekId)} to ${formatRecapDate(dayjs(endWeekId).add(6, "day").format("YYYY-MM-DD"))}`;
}

/** "45 min", or "1 hr 52 min". */
export function formatRecapDuration(seconds: number): string {
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min`;
  const rest = minutes % 60;
  return `${Math.floor(minutes / 60)} hr${rest ? ` ${rest} min` : ""}`;
}

/** Whole hours, once there is at least one. */
export const formatTrainingTime = (seconds: number) =>
  seconds < 3600 ? formatRecapDuration(seconds) : `${Math.round(seconds / 3600).toLocaleString("en-US")} hr`;

export type RecapDayRow = {
  month: number;
  /** "Oct" */
  label: string;
  /** One entry per day of the month: whether the user trained. */
  days: boolean[];
  activeDays: number;
};

/** One row per month, from the user's first active month to December. */
export function getDayRows({ year, activeDateKeys }: YearRecap): RecapDayRow[] {
  const active = new Set(activeDateKeys);
  const firstMonth = Number(activeDateKeys[0].slice(5, 7));
  return Array.from({ length: 13 - firstMonth }, (_, index) => {
    const start = dayjs(`${year}-${String(firstMonth + index).padStart(2, "0")}-01`);
    const days = Array.from({ length: start.daysInMonth() }, (_day, day) => active.has(start.add(day, "day").format("YYYY-MM-DD")));
    return { month: firstMonth + index, label: start.format("MMM"), days, activeDays: days.filter(Boolean).length };
  });
}

export type RecapGainDisplay = {
  /** "Bench Press, up 30 lbs" */
  title: string;
  /** Oldest first. `label` is the value with its unit, such as "155 lbs". */
  points: { dateKey: string; value: number; label: string }[];
};

export function getGainDisplay({ name, type, units, distanceUnit, points }: RecapGain): RecapGainDisplay {
  const toRecord = (score: number) => ({ score, units, distanceUnit }) as ExerciseRecord;
  const unit = getRecordUnit(type, toRecord(0));
  const values = points.map(({ dateKey, score }) => ({ dateKey, value: getRecordValue(type, toRecord(score), unit) }));
  const gain = formatRecordGain(type, values.map(({ dateKey, value }) => ({ date: new Date(dateKey), value })), unit);
  return {
    title: gain ? `${name}, up ${gain.replace("+", "")}` : name,
    points: values.map((point) => ({
      ...point,
      label: [formatRecordValue(type, point.value), unit].filter(Boolean).join(" "),
    })),
  };
}
