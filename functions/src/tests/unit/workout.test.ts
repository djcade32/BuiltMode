/// <reference types="jest" />
import { UserWeekAggregate } from "@builtmode/shared/types/user";
import { calculateModeScore, getLast30DayDateKeys, getPreviousScoringWeek } from "../../firestore/workout.js";
import { ModeScoreInput } from "../../types/workout.js";

describe("calculateModeScore", () => {
  test("returns proper metrics and mode score calculations", () => {
    const input: ModeScoreInput = {
      weeklyAdherenceStreak: 0,
      completedWorkoutsThisWeek: 2,
      completedWorkoutsLast30Days: 1,
      weeklyTarget: 4,
    };
    const metrics = calculateModeScore(input);
    expect(metrics).toMatchObject({
      modeScore: 28,
      streakScore: 0,
      weeklyAdherenceRateScore: 50,
      activity30DayScore: 3,
      activeDaysLast30: 1,
    });
  });

  const successfulWeek: ModeScoreInput = {
    weeklyAdherenceStreak: 4,
    completedWorkoutsThisWeek: 3,
    weeklyTarget: 3,
    completedWorkoutsLast30Days: 12,
  };

  test.each([0, 1, 11, 12, 30])("rolling activity of %i days does not change the score", (activeDays) => {
    expect(calculateModeScore({ ...successfulWeek, completedWorkoutsLast30Days: activeDays }).modeScore).toBe(70);
  });

  test.each([2, 3, 5, 7])("meeting a %i-day target earns the same score", (weeklyTarget) => {
    expect(calculateModeScore({
      ...successfulWeek, weeklyTarget, completedWorkoutsThisWeek: weeklyTarget,
    }).modeScore).toBe(70);
  });

  test("extra training days do not increase the score", () => {
    expect(calculateModeScore({ ...successfulWeek, completedWorkoutsThisWeek: 7 }).modeScore).toBe(70);
  });

  test("starting a new week preserves the previous week's adherence, including a changed target", () => {
    expect(calculateModeScore({
      ...successfulWeek,
      weeklyTarget: 5,
      completedWorkoutsThisWeek: 0,
      completedWorkoutsLastFinalizedWeek: 3,
      weeklyTargetLastFinalizedWeek: 3,
    }).modeScore).toBe(70);
  });

  test("current progress can improve on a previously missed target", () => {
    expect(calculateModeScore({
      ...successfulWeek,
      completedWorkoutsLastFinalizedWeek: 1,
      weeklyTargetLastFinalizedWeek: 3,
    }).modeScore).toBe(70);
  });

  test("a missed target lowers the score when finalized without the previous-week baseline", () => {
    expect(calculateModeScore({
      ...successfulWeek, weeklyAdherenceStreak: 0, completedWorkoutsThisWeek: 2,
    }).modeScore).toBe(37);
  });

  test("score stays within zero and one hundred", () => {
    expect(calculateModeScore({
      ...successfulWeek, weeklyAdherenceStreak: 0, completedWorkoutsThisWeek: 0,
    }).modeScore).toBe(0);
    expect(calculateModeScore({
      ...successfulWeek, weeklyAdherenceStreak: 20, completedWorkoutsThisWeek: 7,
    }).modeScore).toBe(100);
  });
});

describe("getPreviousScoringWeek", () => {
  const week = (weekId: string, fields: Partial<UserWeekAggregate> = {}) => ({
    weekId, isOfficialWeek: true, isDeloadWeek: false, weeklyTargetDays: 3, ...fields,
  } as UserWeekAggregate);

  test("chooses the most recent eligible week without reordering the input", () => {
    const weeks = [
      week("2026-10-05"), week("2026-10-12"),
      week("2026-10-19", { isDeloadWeek: true }),
      week("2026-10-26", { isOfficialWeek: false }),
      week("2026-11-02", { weeklyTargetDays: 0 }),
    ];
    expect(getPreviousScoringWeek(weeks)?.weekId).toBe("2026-10-12");
    expect(weeks[0].weekId).toBe("2026-10-05");
  });

  test("does not wait for the scheduled job to finalize an already-ended week", () => {
    const previous = { ...week("2026-10-12"), finalizedAt: null };
    expect(getPreviousScoringWeek([previous])).toBe(previous);
  });

  test("returns no baseline when there are no eligible weeks", () => {
    expect(getPreviousScoringWeek([week("2026-10-05", { isOfficialWeek: false })])).toBeUndefined();
    expect(getPreviousScoringWeek([])).toBeUndefined();
  });
});

describe("returns the previous 30 local date keys including today", () => {
  test("returns proper metrics and mode score calculations", () => {
    const localDateKey = "2026-03-12";
    const last30DateKeys = getLast30DayDateKeys(localDateKey);
    const expected = new Set([
      "2026-03-12",
      "2026-03-11",
      "2026-03-10",
      "2026-03-09",
      "2026-03-08",
      "2026-03-07",
      "2026-03-06",
      "2026-03-05",
      "2026-03-04",
      "2026-03-03",
      "2026-03-02",
      "2026-03-01",
      "2026-02-28",
      "2026-02-27",
      "2026-02-26",
      "2026-02-25",
      "2026-02-24",
      "2026-02-23",
      "2026-02-22",
      "2026-02-21",
      "2026-02-20",
      "2026-02-19",
      "2026-02-18",
      "2026-02-17",
      "2026-02-16",
      "2026-02-15",
      "2026-02-14",
      "2026-02-13",
      "2026-02-12",
      "2026-02-11",
    ]);
    expect(last30DateKeys).toEqual(expected);
  });
});
