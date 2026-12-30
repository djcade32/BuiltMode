/// <reference types="jest" />
import type { ExerciseRecordHistoryEntry } from "@builtmode/shared/schemas/exerciseStats";
import type { Exercise } from "@builtmode/shared/types/workout";
import { Timestamp } from "firebase-admin/firestore";
import { buildYearRecap, MAX_WORKOUT_SECONDS, type RecapWeekAggregate, type RecapWorkout } from "../../services/yearRecap.js";
import { addWeeks } from "../../utils/time.js";

const bench = (sets = 1): Exercise => ({
  id: "1", exerciseId: "bench-press", name: "Bench Press", metricType: "weight_reps", units: "lbs",
  sets: Array.from({ length: sets }, (_, id) => ({ id: String(id), weight: 100, reps: 5 })),
});
const workout = (localDateKey: string, changes: Partial<RecapWorkout> = {}): RecapWorkout =>
  ({ localDateKey, duration: 3600, exercises: [bench()], ...changes });

/** One letter per week from April 6: H hit, M missed, D deload, P practice. */
const weeks = (pattern: string): RecapWeekAggregate[] => [...pattern].map((letter, index) => ({
  weekId: addWeeks("2026-04-06", index), isOfficialWeek: letter !== "P", isDeloadWeek: letter === "D",
  metTargetThisWeek: letter === "H", weeklyTargetDays: 4,
}));

const record = (date: string, score: number, changes: Partial<ExerciseRecordHistoryEntry> = {}): ExerciseRecordHistoryEntry => ({
  recordType: "maxWeight", score, set: { id: "a", weight: score, reps: 1 }, units: "kg",
  sessionId: date, achievedAt: Timestamp.fromDate(new Date(`${date}T18:00:00Z`)), ...changes,
});

const build = (input: Partial<Parameters<typeof buildYearRecap>[0]> = {}) => buildYearRecap({
  year: 2026, homeTimezone: "America/New_York", workouts: [workout("2026-04-07")], weeks: [], recordHistories: [], ...input,
})!;

test("there is no recap without a workout", () => {
  expect(buildYearRecap({ year: 2026, homeTimezone: "UTC", workouts: [], weeks: weeks("M"), recordHistories: [] })).toBeNull();
});

describe("weeks", () => {
  test("a deload pauses a streak without counting toward it, and practice weeks are left out", () => {
    const recap = build({ weeks: weeks("PHHDHMH") });
    expect(recap.weeks.map((week) => week.result)).toEqual(["met", "met", "deload", "met", "missed", "met"]);
    expect(recap.startDateKey).toBe("2026-04-13");
    expect(recap.bestStreak).toEqual({ weeks: 3, startWeekId: "2026-04-13", endWeekId: "2026-05-04" });
    expect(recap.endingStreak).toBe(1);
  });

  test("missed weeks in a row are one slip, even around a deload", () => {
    const recap = build({ weeks: weeks("HMHMDMHM") });
    expect(recap.comebacks).toEqual([
      { missedWeeks: 1, backWeekId: "2026-04-20" }, { missedWeeks: 2, backWeekId: "2026-05-18" },
    ]);
    // The last one hasn't been recovered from.
    expect(recap.slips).toBe(3);
    expect(recap.endingStreak).toBe(0);
  });

  test("the target is given only when it stayed the same", () => {
    const [first, second] = weeks("HH");
    expect(build({ weeks: [first, second] }).weeklyTargetDays).toBe(4);
    expect(build({ weeks: [first, { ...second, weeklyTargetDays: 5 }] }).weeklyTargetDays).toBeNull();
    expect(build().weeklyTargetDays).toBeNull();
  });
});

describe("workouts", () => {
  test("two workouts in a day are one active day", () => {
    const recap = build({ workouts: ["2026-04-07", "2026-04-07", "2026-04-14", "2026-05-01"].map((day) => workout(day)) });
    expect(recap).toMatchObject({
      workouts: 4, activeDateKeys: ["2026-04-07", "2026-04-14", "2026-05-01"],
      topWeekday: { weekday: 2, days: 2 }, strongestMonth: { month: 4, days: 2 }, startDateKey: "2026-04-07",
    });
  });

  test("a timer left running doesn't count as the longest workout or toward the total", () => {
    const recap = build({ workouts: [
      workout("2026-04-07"), workout("2026-04-08", { duration: MAX_WORKOUT_SECONDS }),
      workout("2026-04-09", { duration: MAX_WORKOUT_SECONDS + 1 }),
    ] });
    expect(recap.longestWorkout).toEqual({ seconds: MAX_WORKOUT_SECONDS, dateKey: "2026-04-08" });
    expect(recap.trainingSeconds).toBe(3600 + MAX_WORKOUT_SECONDS);
  });

  test("counts logged sets, and an exercise once per workout", () => {
    const unlogged: Exercise = { ...bench(), exerciseId: "squat", name: "Squat", sets: [{ id: "1" }] };
    const yoga: Exercise = { ...bench(), exerciseId: "yoga", name: "Yoga", metricType: "completion", units: null, sets: [{ id: "1" }] };
    const recap = build({ workouts: [
      workout("2026-04-07", { exercises: [bench(3), bench(2), unlogged, yoga] }), workout("2026-04-08"),
    ] });
    expect(recap).toMatchObject({ sets: 6, exercises: 2, topExercise: { name: "Bench Press", sessions: 2 } });
  });
});

describe("records", () => {
  test("a first-ever record isn't a PR, and one workout counts once per exercise", () => {
    const entries = [
      record("2026-04-07", 70), record("2026-05-12", 75), record("2026-05-12", 80, { recordType: "bestSet" }),
      record("2026-04-07", 78, { recordType: "bestSet" }), record("2026-11-03", 84),
    ];
    const recap = build({ recordHistories: [{ name: "Bench Press", entries }] });
    expect(recap.recordCount).toBe(2);
    expect(recap.biggestGain).toMatchObject({ name: "Bench Press", type: "maxWeight", units: "kg" });
    expect(recap.biggestGain?.points.map((point) => point.score)).toEqual([70, 75, 84]);
  });

  test("a record from last year is beaten, not repeated, and local dates decide the year", () => {
    const newYearsEve = record("2026-12-31", 90, { achievedAt: Timestamp.fromDate(new Date("2027-01-01T03:00:00Z")) });
    const nextYear = record("2027-01-01", 95, { achievedAt: Timestamp.fromDate(new Date("2027-01-01T18:00:00Z")) });
    const recap = build({ recordHistories: [{ name: "Row", entries: [record("2025-12-01", 80), newYearsEve, nextYear] }] });
    expect(recap.recordCount).toBe(1);
    expect(recap.biggestGain).toBeNull();
  });

  test("the most weight added wins over a bigger percentage", () => {
    const recap = build({ recordHistories: [
      { name: "Curl", entries: [record("2026-04-07", 5), record("2026-05-07", 10)] },
      { name: "Squat", entries: [record("2026-04-07", 100), record("2026-05-07", 120)] },
      { name: "Push-up", entries: [record("2026-04-07", 1, { recordType: "maxReps" }), record("2026-05-07", 90, { recordType: "maxReps" })] },
    ] });
    expect(recap.biggestGain?.name).toBe("Squat");
  });
});
