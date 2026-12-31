import { buildHomeWidgetTimeline, EMPTY_WIDGET_STATE, type HomeWidgetData } from "@/lib/utils/widgetState";

const NEW_YORK = "America/New_York";

type Overrides = {
  user?: Record<string, unknown>;
  week?: Partial<NonNullable<HomeWidgetData["week"]>> | null;
  streak?: number;
  workoutCountByDate?: Record<string, number>;
};

const buildData = ({ user, week, streak = 12, workoutCountByDate = {} }: Overrides = {}) =>
  ({
    user: { homeTimezone: NEW_YORK, weeklyTargetDays: 4, officialWeekStatus: "official", officialStartWeekId: "2026-01-05", ...user },
    week: week === null ? null : { activeDaysThisWeek: 2, metTargetThisWeek: false, isDeloadWeek: false, ...week },
    stats: { currentWeekStreak: streak },
    workoutCountByDate,
  }) as HomeWidgetData;

/** The state shown at a moment: the last entry that has started. */
const stateAt = (data: HomeWidgetData, now: string, at = now) =>
  buildHomeWidgetTimeline(data, new Date(now))
    .filter((entry) => entry.date <= new Date(at))
    .at(-1)!.props;

// Friday, June 12, 2026 at noon in New York. The next reset is Monday, June 15 at 4 AM.
const FRIDAY = "2026-06-12T12:00:00-04:00";
const BEFORE_RESET = "2026-06-15T03:59:00-04:00";
const AFTER_RESET = "2026-06-15T04:00:00-04:00";
const timestamp = (date: string) => ({ seconds: new Date(date).getTime() / 1000, nanoseconds: 0 });

describe("buildHomeWidgetTimeline", () => {
  it("shows what is left this week", () => {
    expect(stateAt(buildData(), FRIDAY)).toMatchObject({
      status: "active",
      activeDays: 2,
      targetDays: 4,
      detail: "2 to go, 3 days left",
      streakWeeks: 12,
    });
  });

  it("stops counting today once the user has trained", () => {
    const data = buildData({ workoutCountByDate: { "2026-06-12": 1 } });
    expect(stateAt(data, FRIDAY).detail).toBe("2 to go, 2 days left");
  });

  it("counts down after midnight and never shows an unreachable target", () => {
    const data = buildData({ week: { activeDaysThisWeek: 3 } });
    expect(stateAt(data, FRIDAY, "2026-06-14T00:00:00-04:00").detail).toBe("1 to go, 1 day left");
    expect(stateAt(buildData(), FRIDAY, "2026-06-14T00:00:00-04:00").detail).toBe("New week starts Monday");
  });

  it("ends the streak at Monday 4 AM when the target was missed", () => {
    expect(stateAt(buildData(), FRIDAY, BEFORE_RESET)).toMatchObject({ activeDays: 2, streakWeeks: 12 });
    expect(stateAt(buildData(), FRIDAY, AFTER_RESET)).toMatchObject({
      activeDays: 0,
      streakWeeks: 0,
      detail: "4 to go, 7 days left",
    });
  });

  it("keeps the streak after a met week, then ends it after a second week without workouts", () => {
    const data = buildData({ week: { activeDaysThisWeek: 4, metTargetThisWeek: true } });
    expect(stateAt(data, FRIDAY)).toMatchObject({ status: "met", detail: "Target met" });
    expect(stateAt(data, FRIDAY, AFTER_RESET)).toMatchObject({ status: "active", streakWeeks: 12 });
    expect(stateAt(data, FRIDAY, "2026-06-22T04:00:00-04:00").streakWeeks).toBe(0);
  });

  it("protects the streak through a deload week", () => {
    const data = buildData({ week: { activeDaysThisWeek: 0, isDeloadWeek: true } });
    expect(stateAt(data, FRIDAY)).toMatchObject({ status: "deload", detail: "Streak protected" });
    expect(stateAt(data, FRIDAY, AFTER_RESET)).toMatchObject({ status: "active", streakWeeks: 12 });
  });

  it("starts a scheduled deload and a new target at the reset", () => {
    const data = buildData({
      user: {
        pendingDeloadWeekStartsAt: timestamp(AFTER_RESET),
        pendingWeeklyTargetDays: 5,
        pendingWeeklyTargetStartsAt: timestamp(AFTER_RESET),
      },
    });
    expect(stateAt(data, FRIDAY, BEFORE_RESET)).toMatchObject({ status: "active", targetDays: 4 });
    expect(stateAt(data, FRIDAY, AFTER_RESET)).toMatchObject({ status: "deload", targetDays: 5 });
    expect(stateAt(data, FRIDAY, "2026-06-22T04:00:00-04:00")).toMatchObject({ status: "active", targetDays: 5 });
  });

  it("moves from the practice week to the first official week", () => {
    const data = buildData({ user: { officialWeekStatus: "practice", officialStartWeekId: "2026-06-15" }, streak: 0 });
    expect(stateAt(data, FRIDAY)).toMatchObject({ status: "practice", detail: "Official start Monday" });
    expect(stateAt(data, FRIDAY, AFTER_RESET)).toMatchObject({ status: "active", activeDays: 0, streakWeeks: 0 });
  });

  it("handles a week the server has not created yet", () => {
    expect(stateAt(buildData({ week: null }), FRIDAY)).toMatchObject({ activeDays: 0, targetDays: 4 });
  });

  it("moves today's calendar cell forward at midnight", () => {
    const data = buildData({ workoutCountByDate: { "2026-06-12": 1 } });
    const friday = stateAt(data, FRIDAY);
    const saturday = stateAt(data, FRIDAY, "2026-06-13T00:00:00-04:00");
    expect(friday.calendarCells[friday.todayCell]).toBe("1");
    expect(friday.calendarDays[friday.todayCell]).toBe(12);
    expect(friday.calendarDays).toHaveLength(friday.calendarCells.length);
    expect(saturday.calendarCells[saturday.todayCell]).toBe("0");
    expect(saturday.todayCell % 7).toBe(5);
  });

  it.each([
    ["Asia/Kolkata", "2026-06-12T12:00:00+05:30", "2026-06-14T22:30:00.000Z"],
    // Clocks go back in New York on Sunday, November 1, 2026.
    [NEW_YORK, "2026-10-30T12:00:00-04:00", "2026-11-02T09:00:00.000Z"],
    // Clocks go forward in New York on Sunday, March 8, 2026.
    [NEW_YORK, "2026-03-06T12:00:00-05:00", "2026-03-09T08:00:00.000Z"],
  ])("resets at 4 AM local time in %s from %s", (homeTimezone, now, reset) => {
    const data = buildData({ user: { homeTimezone } });
    const firstNewWeek = buildHomeWidgetTimeline(data, new Date(now)).find((entry) => entry.props.activeDays === 0);
    expect(firstNewWeek?.date.toISOString()).toBe(reset);
  });

  it("starts a scheduled deload on the Monday after clocks go forward", () => {
    const reset = "2026-03-09T04:00:00-04:00";
    const data = buildData({ user: { pendingDeloadWeekStartsAt: timestamp(reset) } });
    expect(stateAt(data, "2026-03-06T12:00:00-05:00", reset).status).toBe("deload");
  });

  it("keeps entries in order and ends by asking the user to open the app", () => {
    const entries = buildHomeWidgetTimeline(buildData(), new Date(FRIDAY));
    const times = entries.map((entry) => entry.date.getTime());
    expect(times).toEqual([...new Set(times)].sort((a, b) => a - b));
    expect(entries.at(-1)).toEqual({ date: new Date("2026-06-26T04:00:00.000Z"), props: EMPTY_WIDGET_STATE });
  });

  it("never contains null, which iOS can't save", () => {
    const values = buildHomeWidgetTimeline(buildData({ week: null }), new Date(FRIDAY)).flatMap((entry) =>
      Object.values(entry.props),
    );
    expect(values.every((value) => value !== null && value !== undefined)).toBe(true);
  });
});
