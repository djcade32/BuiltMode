import {
  formatRangeLabel,
  getConsistencyChart,
  getModeScoreTrend,
  getMuscleWorkoutCounts,
  getRangeStart,
  getRangeStartWeekId,
  getTrainingBreakdown,
  getTrainingSummary,
} from "@/lib/utils/progress";
import { UserMonthAggregate, UserWeekAggregate } from "@builtmode/shared";

const CURRENT = "2026-12-07";

const week = (weekId: string, overrides: Partial<UserWeekAggregate> = {}): UserWeekAggregate =>
  ({
    uid: "alice",
    weekId,
    isOfficialWeek: true,
    weeklyTargetDays: 4,
    activeDaysThisWeek: 4,
    metTargetThisWeek: true,
    streakWeeks: 1,
    streakStatus: "active",
    isDeloadWeek: false,
    modeScore: 50,
    scoreVersion: 1,
    ...overrides,
  }) as UserWeekAggregate;

const month = (monthId: string, workoutCountByDate: Record<string, number>) =>
  ({ uid: "alice", monthId, workoutCountByDate }) as UserMonthAggregate;

describe("getRangeStartWeekId", () => {
  test("counts back from the current week, including it", () => {
    expect(getRangeStartWeekId("4W", CURRENT)).toBe("2026-11-16");
    expect(getRangeStartWeekId("12W", CURRENT)).toBe("2026-09-21");
    expect(getRangeStartWeekId("1Y", CURRENT)).toBe("2025-12-15");
  });

  test("has no start for All Time", () => {
    expect(getRangeStartWeekId("ALL", CURRENT)).toBeNull();
  });
});

describe("getTrainingSummary", () => {
  test("counts only workouts dated inside the range", () => {
    const summary = getTrainingSummary({
      weeks: [],
      months: [month("2026-11", { "2026-11-15": 1, "2026-11-16": 2 }), month("2026-12", { "2026-12-08": 1, "2026-12-12": 5 })],
      startDateKey: "2026-11-16",
      endDateKey: "2026-12-11",
      currentWeekId: CURRENT,
    });
    expect(summary.workouts).toBe(3);
  });

  test("adherence caps extra days and skips practice, deload and unfinished weeks", () => {
    const summary = getTrainingSummary({
      weeks: [
        week("2026-11-09", { activeDaysThisWeek: 6, weeklyTargetDays: 4 }), // counts as 4 of 4
        week("2026-11-16", { activeDaysThisWeek: 1, weeklyTargetDays: 4 }), // 1 of 4
        week("2026-11-23", { isDeloadWeek: true, activeDaysThisWeek: 0 }),
        week("2026-11-30", { isOfficialWeek: false, activeDaysThisWeek: 0 }),
        week(CURRENT, { activeDaysThisWeek: 0 }),
      ],
      months: [],
      startDateKey: null,
      endDateKey: "2026-12-11",
      currentWeekId: CURRENT,
    });
    expect(summary.adherence).toBe(63); // 5 of 8 days
    expect(summary.activeDays).toBe(7);
  });

  test("adherence is null before any official week has finished", () => {
    const summary = getTrainingSummary({
      weeks: [week(CURRENT)],
      months: [],
      startDateKey: null,
      endDateKey: "2026-12-11",
      currentWeekId: CURRENT,
    });
    expect(summary.adherence).toBeNull();
  });
});

describe("getModeScoreTrend", () => {
  test("uses saved scores for finished weeks and the live score for this week", () => {
    const trend = getModeScoreTrend(
      [week("2026-11-23", { modeScore: 40 }), week("2026-11-30", { modeScore: null }), week(CURRENT, { modeScore: 70 })],
      CURRENT,
      84,
    );
    expect(trend.points).toEqual([
      { weekId: "2026-11-23", value: 40, isCurrent: false },
      { weekId: CURRENT, value: 84, isCurrent: true },
    ]);
    expect(trend.latest).toBe(84);
    expect(trend.change).toBe(44);
  });

  test("has no change with a single point", () => {
    expect(getModeScoreTrend([week(CURRENT)], CURRENT, 50).change).toBeNull();
  });
});

describe("getConsistencyChart", () => {
  test("shows each week against its own target", () => {
    const chart = getConsistencyChart(
      [
        week("2026-11-23", { weeklyTargetDays: 3, activeDaysThisWeek: 3 }),
        week("2026-11-30", { weeklyTargetDays: 5, activeDaysThisWeek: 2, metTargetThisWeek: false }),
        week(CURRENT, { weeklyTargetDays: 5, activeDaysThisWeek: 1, metTargetThisWeek: false }),
      ],
      CURRENT,
    );
    expect(chart.unit).toBe("week");
    expect(chart.bars.map((bar) => [bar.target, bar.status, bar.isCurrent])).toEqual([
      [3, "met", false],
      [5, "missed", false],
      [5, "missed", true],
    ]);
    expect(chart.bars[1].detail).toBe("Week of Nov 30 · 2 of 5 days");
  });

  test("marks deload and practice weeks", () => {
    const chart = getConsistencyChart(
      [week("2026-11-23", { isOfficialWeek: false }), week("2026-11-30", { isDeloadWeek: true })],
      CURRENT,
    );
    expect(chart.bars.map((bar) => bar.status)).toEqual(["practice", "deload"]);
  });

  test("groups long ranges by month as the share of weeks met", () => {
    const weeks = [
      ...["2026-09-07", "2026-09-14", "2026-09-21", "2026-09-28"].map((id, index) =>
        week(id, { metTargetThisWeek: index !== 0 }),
      ),
      ...["2026-10-05", "2026-10-12", "2026-10-19", "2026-10-26"].map((id) => week(id)),
      ...["2026-11-02", "2026-11-09", "2026-11-16", "2026-11-23", "2026-11-30"].map((id) => week(id, { isDeloadWeek: true })),
    ];
    const chart = getConsistencyChart(weeks, CURRENT);
    expect(chart.unit).toBe("month");
    expect(chart.bars.map((bar) => [bar.key, bar.value, bar.status])).toEqual([
      ["2026-09", 0.75, "met"],
      ["2026-10", 1, "met"],
      ["2026-11", 0, "deload"],
    ]);
    expect(chart.bars[0].detail).toBe("Sep 2026 · Target met 3 of 4 weeks");
  });
});

test("formatRangeLabel shows the year once when both dates share it", () => {
  expect(formatRangeLabel("2026-09-21", "2026-12-11")).toBe("Sep 21 – Dec 11, 2026");
  expect(formatRangeLabel("2025-12-15", "2026-12-11")).toBe("Dec 15, 2025 – Dec 11, 2026");
});

test("getTrainingBreakdown sorts types by count and leaves out unused ones", () => {
  const breakdown = getTrainingBreakdown({
    strength: 35, conditioning: 9, mixed: 3, skill: 0, recovery: 0, cardio: 7, other: 0,
  });
  expect(breakdown.total).toBe(54);
  expect(breakdown.rows.map((row) => [row.label, row.count, row.percent])).toEqual([
    ["Strength", 35, 65],
    ["Conditioning", 9, 17],
    ["Cardio", 7, 13],
    ["Mixed", 3, 6],
  ]);
  expect(getTrainingBreakdown({ strength: 0, conditioning: 0, mixed: 0, skill: 0, recovery: 0, cardio: 0, other: 0 }))
    .toEqual({ total: 0, rows: [] });
});

test("getRangeStart is Monday at 4:00 AM in the user's timezone", () => {
  const now = new Date("2026-12-10T12:00:00Z");
  expect(getRangeStart("4W", "America/New_York", now)?.toISOString()).toBe("2026-11-16T09:00:00.000Z");
  // Before 4:00 AM on Monday, the previous week is still the current one.
  expect(getRangeStart("4W", "America/New_York", new Date("2026-12-07T08:59:00Z"))?.toISOString())
    .toBe("2026-11-09T09:00:00.000Z");
  expect(getRangeStart("ALL", "America/New_York", now)).toBeNull();
});

test("getMuscleWorkoutCounts counts a workout once per main muscle", () => {
  const bench = { exerciseId: "bench-press", setCount: 3 };
  const inclineBench = { exerciseId: "incline-bench-press", setCount: 3 };
  const squat = { exerciseId: "back-squat", setCount: 3 };
  expect(getMuscleWorkoutCounts([[bench, inclineBench], [bench, squat], [{ ...squat, setCount: 0 }]], [])).toEqual([
    { muscle: "chest", workoutCount: 2 },
    { muscle: "glutes", workoutCount: 1 },
    { muscle: "quads", workoutCount: 1 },
  ]);
  expect(getMuscleWorkoutCounts([], [])).toEqual([]);
});
