import { Exercise, getExerciseId } from "@builtmode/shared";
import { ExerciseRecordHistoryEntry } from "@builtmode/shared/schemas/exerciseStats";
import { RecapGain, RecapWeek, YearRecap } from "@builtmode/shared/schemas/yearRecap";
import { ExerciseSet } from "@builtmode/shared/types/workout";
import { UserWeekAggregate, Workout } from "../types/workout.js";
import { handleGetLocalDateKey } from "../utils/weekId.js";

/** Longer workouts are left out of time totals, because the timer was probably left running. */
export const MAX_WORKOUT_SECONDS = 4 * 60 * 60;

export type RecapWorkout = Pick<Workout, "localDateKey" | "duration" | "exercises">;
export type RecapWeekAggregate = Pick<
  UserWeekAggregate,
  "weekId" | "isOfficialWeek" | "isDeloadWeek" | "metTargetThisWeek" | "weeklyTargetDays"
>;
export type ExerciseRecordHistory = { name: string; entries: ExerciseRecordHistoryEntry[] };

type RecapInput = {
  year: number;
  homeTimezone: string;
  /** This year's workouts, oldest first, without voided ones. */
  workouts: RecapWorkout[];
  /** This year's weeks, oldest first. */
  weeks: RecapWeekAggregate[];
  /** Every PR each exercise has ever set, from any year. */
  recordHistories: ExerciseRecordHistory[];
};

/** Calculates every number in the yearly recap. Returns null when there were no workouts. */
export function buildYearRecap({ year, homeTimezone, workouts, weeks, recordHistories }: RecapInput): YearRecap | null {
  if (!workouts.length) return null;

  const officialWeeks = weeks.filter((week) => week.isOfficialWeek);
  const recapWeeks = officialWeeks.map(toRecapWeek);
  const targets = new Set(officialWeeks.map((week) => week.weeklyTargetDays));
  const activeDateKeys = [...new Set(workouts.map((workout) => workout.localDateKey))].sort();
  const topWeekday = getMostCommon(activeDateKeys.map((key) => new Date(`${key}T00:00:00Z`).getUTCDay()));
  const strongestMonth = getMostCommon(activeDateKeys.map((key) => Number(key.slice(5, 7))));

  return {
    year,
    startDateKey: recapWeeks[0]?.weekId ?? activeDateKeys[0],
    weeks: recapWeeks,
    weeklyTargetDays: targets.size === 1 ? officialWeeks[0].weeklyTargetDays : null,
    activeDateKeys,
    workouts: workouts.length,
    topWeekday: { weekday: topWeekday.value, days: topWeekday.count },
    strongestMonth: { month: strongestMonth.value, days: strongestMonth.count },
    ...getStreaks(recapWeeks),
    ...getComebacks(recapWeeks),
    ...getTrainingTotals(workouts),
    ...getRecordTotals(recordHistories, year, homeTimezone),
  };
}

function toRecapWeek({ weekId, isDeloadWeek, metTargetThisWeek }: RecapWeekAggregate): RecapWeek {
  return { weekId, result: isDeloadWeek ? "deload" : metTargetThisWeek ? "met" : "missed" };
}

/** The most frequent value. The earliest one wins a tie. */
function getMostCommon(values: number[]): { value: number; count: number } {
  const counts = new Map<number, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  let best = { value: values[0], count: 0 };
  for (const [value, count] of counts) if (count > best.count) best = { value, count };
  return best;
}

/** Deload weeks pause a streak: they neither add to it nor end it. */
function getStreaks(weeks: RecapWeek[]): Pick<YearRecap, "bestStreak" | "endingStreak"> {
  let current = null as YearRecap["bestStreak"];
  let best = null as YearRecap["bestStreak"];
  for (const { weekId, result } of weeks) {
    if (result === "missed") current = null;
    if (result !== "met") continue;
    current = { weeks: (current?.weeks ?? 0) + 1, startWeekId: current?.startWeekId ?? weekId, endWeekId: weekId };
    if (!best || current.weeks > best.weeks) best = current;
  }
  return { bestStreak: best, endingStreak: current?.weeks ?? 0 };
}

/** Missed weeks in a row are one slip, and hitting the target again is the comeback. */
function getComebacks(weeks: RecapWeek[]): Pick<YearRecap, "slips" | "comebacks"> {
  const comebacks: YearRecap["comebacks"] = [];
  let missedWeeks = 0;
  for (const { weekId, result } of weeks) {
    if (result === "missed") missedWeeks++;
    if (result === "met" && missedWeeks > 0) {
      comebacks.push({ missedWeeks, backWeekId: weekId });
      missedWeeks = 0;
    }
  }
  return { slips: comebacks.length + (missedWeeks > 0 ? 1 : 0), comebacks };
}

const isLogged = (set: ExerciseSet) =>
  !!(set.weight || set.reps || set.distanceMiles || set.durationSec || set.timeSeconds || set.calories);

/** Sets with a value entered. A completion-only activity, such as a class, has no sets to count. */
const countSets = ({ metricType, sets }: Exercise) => (metricType === "completion" ? 0 : sets.filter(isLogged).length);

function getTrainingTotals(
  workouts: RecapWorkout[],
): Pick<YearRecap, "trainingSeconds" | "sets" | "exercises" | "topExercise" | "longestWorkout"> {
  const sessionsById = new Map<string, { name: string; sessions: number }>();
  let trainingSeconds = 0;
  let sets = 0;
  let longestWorkout: YearRecap["longestWorkout"] = null;

  for (const { localDateKey, duration, exercises } of workouts) {
    if (duration > 0 && duration <= MAX_WORKOUT_SECONDS) {
      trainingSeconds += duration;
      if (duration > (longestWorkout?.seconds ?? 0)) longestWorkout = { seconds: duration, dateKey: localDateKey };
    }

    const namesById = new Map<string, string>();
    for (const exercise of exercises) {
      const setCount = countSets(exercise);
      sets += setCount;
      const id = getExerciseId(exercise);
      // Exercises the user added but never logged don't count as performed.
      if (id && (setCount > 0 || exercise.metricType === "completion")) namesById.set(id, exercise.name);
    }
    // The same exercise can appear twice in a workout, but that is one session.
    for (const [id, name] of namesById) {
      sessionsById.set(id, { name, sessions: (sessionsById.get(id)?.sessions ?? 0) + 1 });
    }
  }

  let topExercise: YearRecap["topExercise"] = null;
  for (const exercise of sessionsById.values()) {
    if (exercise.sessions > (topExercise?.sessions ?? 0)) topExercise = exercise;
  }
  return { trainingSeconds, sets, exercises: sessionsById.size, topExercise, longestWorkout };
}

function getRecordTotals(
  histories: ExerciseRecordHistory[],
  year: number,
  homeTimezone: string,
): Pick<YearRecap, "recordCount" | "biggestGain"> {
  let recordCount = 0;
  const gains: RecapGain[] = [];

  for (const { name, entries } of histories) {
    const beatenIn = new Set<string>();
    for (const type of new Set(entries.map((entry) => entry.recordType))) {
      const records = entries
        .filter((entry) => entry.recordType === type)
        .sort((a, b) => a.achievedAt.toMillis() - b.achievedAt.toMillis())
        .map((entry) => ({ ...entry, dateKey: handleGetLocalDateKey(entry.achievedAt.toDate(), homeTimezone) }));
      const isThisYear = ({ dateKey }: { dateKey: string }) => dateKey.startsWith(`${year}-`);

      // The first-ever record had nothing to beat, so it isn't a PR.
      for (const record of records.slice(1)) if (isThisYear(record)) beatenIn.add(record.sessionId);

      const points = records.filter(isThisYear);
      // "Best set" is an estimate, so it isn't used as the headline gain.
      if (type === "bestSet" || points.length < 2) continue;
      const { units, distanceUnit } = points[points.length - 1];
      gains.push({
        name,
        type,
        units,
        ...(distanceUnit && { distanceUnit }),
        points: points.map(({ dateKey, score }) => ({ dateKey, score })),
      });
    }
    recordCount += beatenIn.size;
  }
  return { recordCount, biggestGain: getBiggestGain(gains) };
}

/** The most weight added to a lift. Without one, the largest percentage gain in reps, time or distance. */
function getBiggestGain(gains: RecapGain[]): RecapGain | null {
  const added = ({ points }: RecapGain) => points[points.length - 1].score - points[0].score;
  const weightGains = gains.filter((gain) => gain.type === "maxWeight");
  const [candidates, size] = weightGains.length
    ? [weightGains, added]
    : [gains, (gain: RecapGain) => added(gain) / gain.points[0].score];
  return candidates.reduce<RecapGain | null>((best, gain) => (!best || size(gain) > size(best) ? gain : best), null);
}
