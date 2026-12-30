import {
  formatRecapDuration, formatStreakDates, formatTrainingTime, getDayRows, getGainDisplay, getRecapSlides, getStreakWeeks,
  isNewerUser, isRecapSeason,
} from "@/lib/utils/yearRecap";
import type { RecapWeek, YearRecap } from "@builtmode/shared/schemas/yearRecap";

const week = (weekId: string, result: RecapWeek["result"] = "met"): RecapWeek => ({ weekId, result });

const recap: YearRecap = {
  year: 2026, startDateKey: "2026-10-05", weeks: [], weeklyTargetDays: 3,
  activeDateKeys: ["2026-10-05", "2026-10-31", "2026-12-31"], workouts: 3,
  topWeekday: { weekday: 1, days: 1 }, strongestMonth: { month: 10, days: 2 },
  bestStreak: { weeks: 2, startWeekId: "2026-10-05", endWeekId: "2026-10-19" }, endingStreak: 0,
  slips: 1, comebacks: [{ missedWeeks: 1, backWeekId: "2026-11-02" }],
  trainingSeconds: 3600, sets: 10, exercises: 2, topExercise: { name: "Squat", sessions: 3 },
  longestWorkout: { seconds: 3600, dateKey: "2026-10-05" }, recordCount: 1, biggestGain: null,
};

describe("isRecapSeason", () => {
  const inNewYork = (iso: string) => isRecapSeason(new Date(iso), "America/New_York");

  test("starts at the Monday 4 AM reset in the user's timezone", () => {
    expect(inNewYork("2027-01-04T08:59:00Z")).toBe(false);
    expect(inNewYork("2027-01-04T09:00:00Z")).toBe(true);
    expect(isRecapSeason(new Date("2027-01-04T08:59:00Z"), "Europe/London")).toBe(true);
  });

  test("ends after January 31", () => {
    expect(inNewYork("2027-02-01T04:59:00Z")).toBe(true);
    expect(inNewYork("2027-02-01T05:00:00Z")).toBe(false);
  });
});

describe("getRecapSlides", () => {
  test("shows all eight screens when each has something to say", () => {
    expect(getRecapSlides(recap)).toEqual([
      "cover", "standard", "activeDays", "streak", "comebacks", "training", "records", "closing",
    ]);
  });

  test("skips the empty ones", () => {
    const empty = { ...recap, bestStreak: null, comebacks: [], topExercise: null, recordCount: 0 };
    expect(getRecapSlides(empty)).toEqual(["cover", "standard", "activeDays", "closing"]);
  });

  test("keeps the comebacks screen for someone who never missed", () => {
    expect(getRecapSlides({ ...recap, slips: 0, comebacks: [] })).toContain("comebacks");
  });
});

test("deload weeks don't count toward a full story", () => {
  const weeks = Array.from({ length: 7 }, (_, index) => week(`2026-10-0${index + 1}`));
  expect(isNewerUser({ ...recap, weeks: [...weeks, week("2026-12-07", "deload")] })).toBe(true);
  expect(isNewerUser({ ...recap, weeks: [...weeks, week("2026-12-07")] })).toBe(false);
});

test("the best streak includes the deload inside it and ends on a Sunday", () => {
  const weeks = [week("2026-10-05"), week("2026-10-12", "deload"), week("2026-10-19"), week("2026-10-26", "missed")];
  expect(getStreakWeeks({ ...recap, weeks })).toHaveLength(3);
  expect(formatStreakDates(recap.bestStreak!)).toBe("October 5 to October 25");
});

test("the day grid runs from the first active month to December", () => {
  const rows = getDayRows(recap);
  expect(rows.map(({ label, days, activeDays }) => [label, days.length, activeDays])).toEqual([
    ["Oct", 31, 2], ["Nov", 30, 0], ["Dec", 31, 1],
  ]);
  expect(rows[0].days[30]).toBe(true);
});

test("formats durations", () => {
  expect(formatRecapDuration(45 * 60)).toBe("45 min");
  expect(formatRecapDuration(6720)).toBe("1 hr 52 min");
  expect(formatRecapDuration(7200)).toBe("2 hr");
  expect(formatTrainingTime(1800)).toBe("30 min");
  expect(formatTrainingTime(146.4 * 3600)).toBe("146 hr");
});

test("shows a gain in the unit it was logged in", () => {
  const KG_PER_LB = 0.45359237;
  const points = [{ dateKey: "2026-04-07", score: 155 * KG_PER_LB }, { dateKey: "2026-11-03", score: 185 * KG_PER_LB }];
  const lbs = getGainDisplay({ name: "Bench Press", type: "maxWeight", units: "lbs", points });
  expect(lbs.title).toBe("Bench Press, up 30 lbs");
  expect(lbs.points.map((point) => point.label)).toEqual(["155 lbs", "185 lbs"]);

  const plank = [{ dateKey: "2026-04-07", score: 60 }, { dateKey: "2026-11-03", score: 90 }];
  expect(getGainDisplay({ name: "Plank", type: "longestDuration", units: null, points: plank }).title).toBe("Plank, up 00:30");
});
