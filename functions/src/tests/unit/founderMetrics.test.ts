/// <reference types="jest" />
import {
  computeFounderMetrics,
  FounderMetricsInput,
  getLastFinishedWeekId,
  isExcludedUser,
  MetricsUser,
  MetricsWeek,
} from "../../services/founderMetrics.js";

const TIMEZONE = "America/New_York";

// Signed up Wednesday Nov 25, so the practice week is Nov 23 and the first official week is Nov 30.
const user = (uid: string, overrides: Partial<MetricsUser> = {}): MetricsUser => ({
  uid,
  username: uid,
  createdAt: new Date("2026-11-25T17:00:00Z"),
  homeTimezone: TIMEZONE,
  officialStartWeekId: "2026-11-30",
  weeklyTargetDays: 3,
  ...overrides,
});

const week = (uid: string, weekId: string, overrides: Partial<MetricsWeek> = {}): MetricsWeek => ({
  uid,
  weekId,
  weeklyTargetDays: 3,
  activeDaysThisWeek: 0,
  metTargetThisWeek: false,
  streakWeeks: 0,
  isDeloadWeek: false,
  ...overrides,
});

const metWeek = (uid: string, weekId: string, streakWeeks: number) =>
  week(uid, weekId, { activeDaysThisWeek: 3, metTargetThisWeek: true, streakWeeks });

const emptyInput = (): FounderMetricsInput => ({
  users: [],
  weeks: [],
  workouts: [],
  friendships: [],
  feedPosts: [],
  respects: [],
});

describe("computeFounderMetrics", () => {
  it("keeps inactive users in the adherence total and leaves deload weeks out", () => {
    const input: FounderMetricsInput = {
      ...emptyInput(),
      users: [user("met"), user("missed"), user("noAggregate"), user("deload")],
      weeks: [
        metWeek("met", "2026-12-14", 3),
        week("missed", "2026-12-14", { activeDaysThisWeek: 1 }),
        week("deload", "2026-12-14", { isDeloadWeek: true }),
      ],
    };

    const metrics = computeFounderMetrics(input, "2026-12-14");

    expect(metrics.adherence.metTarget).toEqual({ count: 1, total: 3, percent: 33.3 });
    expect(metrics.adherence.deloadUsers).toBe(1);
    expect(metrics.streaks.onThreePlusWeekStreak).toEqual({ count: 1, total: 3, percent: 33.3 });
    expect(metrics.streaks.averageStreakWeeks).toBe(1);
  });

  it("leaves users who are still in their practice week out of adherence", () => {
    const input: FounderMetricsInput = {
      ...emptyInput(),
      users: [user("official"), user("practice", { officialStartWeekId: "2026-12-21" })],
      weeks: [metWeek("official", "2026-12-14", 1)],
    };

    const metrics = computeFounderMetrics(input, "2026-12-14");

    expect(metrics.growth.totalUsers).toBe(2);
    expect(metrics.adherence.metTarget).toEqual({ count: 1, total: 1, percent: 100 });
  });

  it("ignores users who signed up after the week", () => {
    const input: FounderMetricsInput = {
      ...emptyInput(),
      users: [user("early"), user("late", { createdAt: new Date("2026-12-16T17:00:00Z"), officialStartWeekId: "2026-12-21" })],
    };

    expect(computeFounderMetrics(input, "2026-12-07").growth).toEqual({ totalUsers: 1, newUsers: 0 });
    expect(computeFounderMetrics(input, "2026-12-14").growth).toEqual({ totalUsers: 2, newUsers: 1 });
  });

  it("measures the first official week by weekly target", () => {
    const input: FounderMetricsInput = {
      ...emptyInput(),
      users: [user("twoDay", { weeklyTargetDays: 2 }), user("fourDay", { weeklyTargetDays: 4 })],
      weeks: [
        week("twoDay", "2026-11-30", { weeklyTargetDays: 2, activeDaysThisWeek: 2, metTargetThisWeek: true }),
        week("fourDay", "2026-11-30", { weeklyTargetDays: 4, activeDaysThisWeek: 3 }),
      ],
    };

    const { firstOfficialWeek } = computeFounderMetrics(input, "2026-12-14");

    expect(firstOfficialWeek.logged3PlusDays).toEqual({ count: 1, total: 2, percent: 50 });
    expect(firstOfficialWeek.metTarget).toEqual({ count: 1, total: 2, percent: 50 });
    expect(firstOfficialWeek.metTargetByWeeklyTarget).toEqual({
      "2": { count: 1, total: 1, percent: 100 },
      "4": { count: 0, total: 1, percent: 0 },
    });
  });

  it("works out activation, engagement and retention from workouts", () => {
    const input: FounderMetricsInput = {
      ...emptyInput(),
      users: [user("stayed"), user("left"), user("never")],
      workouts: [
        { uid: "stayed", weekId: "2026-11-23", completedAt: new Date("2026-11-25T19:00:00Z") },
        { uid: "stayed", weekId: "2026-11-30", completedAt: new Date("2026-12-01T17:00:00Z") },
        { uid: "stayed", weekId: "2026-12-14", completedAt: new Date("2026-12-15T17:00:00Z") },
        { uid: "stayed", weekId: "2026-12-14", completedAt: new Date("2026-12-16T17:00:00Z") },
        { uid: "left", weekId: "2026-11-23", completedAt: new Date("2026-11-25T21:00:00Z") },
        // After the week being measured, so it must not count.
        { uid: "never", weekId: "2026-12-21", completedAt: new Date("2026-12-22T17:00:00Z") },
      ],
    };

    const metrics = computeFounderMetrics(input, "2026-12-14");

    expect(metrics.activation.completedFirstWorkout).toEqual({ count: 2, total: 3, percent: 66.7 });
    expect(metrics.activation.medianHoursToFirstWorkout).toBe(3);
    expect(metrics.engagement).toEqual({
      activeUsers: { count: 1, total: 3, percent: 33.3 },
      workouts: 2,
      workoutsPerActiveUser: 2,
    });
    expect(metrics.retention.week1).toEqual({ count: 1, total: 3, percent: 33.3 });
    expect(metrics.retention.week2).toEqual({ count: 0, total: 3, percent: 0 });
    // Signup week Nov 23 plus 4 weeks is Dec 21, which has not happened yet.
    expect(metrics.retention.week4).toEqual({ count: 0, total: 0, percent: null });
    // Once Dec 21 is measured, the late workout counts.
    expect(computeFounderMetrics(input, "2026-12-21").retention.week4).toEqual({ count: 1, total: 3, percent: 33.3 });
  });

  it("counts each friendship once and only this week's respects and posts", () => {
    const input: FounderMetricsInput = {
      ...emptyInput(),
      users: [user("a"), user("b"), user("c")],
      friendships: [
        { uid: "a", friendUid: "b" },
        { uid: "b", friendUid: "a" },
      ],
      feedPosts: [
        { actorUid: "a", weekId: "2026-12-14" },
        { actorUid: "a", weekId: "2026-12-07" },
      ],
      respects: [
        { uid: "a", createdAt: new Date("2026-12-15T17:00:00Z") },
        { uid: "a", createdAt: new Date("2026-12-16T17:00:00Z") },
        // Monday 3 AM in New York is still the week before.
        { uid: "c", createdAt: new Date("2026-12-14T08:00:00Z") },
      ],
    };

    const { social } = computeFounderMetrics(input, "2026-12-14");

    expect(social.usersWithFriend).toEqual({ count: 2, total: 3, percent: 66.7 });
    expect(social.friendships).toBe(1);
    expect(social.feedPosts).toBe(1);
    expect(social.respectsGiven).toBe(2);
    expect(social.usersGivingRespect).toEqual({ count: 1, total: 3, percent: 33.3 });
  });

  it("groups users for interviews by their last four official weeks", () => {
    const input: FounderMetricsInput = {
      ...emptyInput(),
      users: [
        user("steady"),
        user("onOff"),
        user("gone"),
        // Only one official week so far, and they met it.
        user("newcomer", { createdAt: new Date("2026-12-09T17:00:00Z"), officialStartWeekId: "2026-12-14" }),
      ],
      weeks: [
        metWeek("steady", "2026-11-30", 1),
        metWeek("steady", "2026-12-07", 2),
        week("steady", "2026-12-14", { isDeloadWeek: true }),
        metWeek("onOff", "2026-12-07", 1),
        metWeek("newcomer", "2026-12-14", 1),
      ],
    };

    const { interviewGroups } = computeFounderMetrics(input, "2026-12-14");

    expect(interviewGroups).toEqual({
      highlyActive: ["steady", "newcomer"],
      inconsistent: ["onOff"],
      inactive: ["gone"],
    });
  });
});

describe("isExcludedUser", () => {
  it("matches excluded usernames whatever their case", () => {
    expect(isExcludedUser("djcade32")).toBe(true);
    expect(isExcludedUser("John.Doe")).toBe(true);
  });

  it("keeps real accounts", () => {
    expect(isExcludedUser("Doe")).toBe(false);
    expect(isExcludedUser("jaytrescuatro")).toBe(false);
  });
});

describe("getLastFinishedWeekId", () => {
  it("returns last week on Monday after the 4 AM Eastern reset", () => {
    expect(getLastFinishedWeekId(new Date("2026-12-21T17:00:00Z"))).toBe("2026-12-14");
  });

  it("returns the week before that just before the reset", () => {
    expect(getLastFinishedWeekId(new Date("2026-12-21T08:00:00Z"))).toBe("2026-12-07");
  });
});
