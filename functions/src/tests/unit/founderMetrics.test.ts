/// <reference types="jest" />
import {
  computeFounderMetrics,
  FounderMetricsInput,
  getLastFinishedWeekId,
  isExcludedUser,
  MetricsPledge,
  MetricsUser,
  MetricsWeek,
  toDashboardRow,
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
  authAccounts: [],
  users: [],
  weeks: [],
  workouts: [],
  friendships: [],
  feedPosts: [],
  respects: [],
  crewMembers: [],
  crewWorkoutCompletions: [],
  nudges: [],
  pledges: [],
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
        { uid: "a", friendUid: "b", since: null },
        { uid: "b", friendUid: "a", since: null },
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

describe("computeFounderMetrics accountability and crews", () => {
  const WEEK = "2026-12-14";
  const workout = (uid: string, weekId: string, completedAt = "2026-12-15T17:00:00Z") => ({
    uid,
    weekId,
    completedAt: new Date(completedAt),
  });
  const member = (crewId: string, uid: string, joinedAt = "2026-12-02T17:00:00Z") => ({
    crewId,
    uid,
    joinedAt: new Date(joinedAt),
  });
  const pledge = (uid: string, overrides: Partial<MetricsPledge> = {}): MetricsPledge => ({
    uid,
    startWeekId: "2026-12-07",
    weeks: 4,
    timesPerWeek: 3,
    daysByWeek: {},
    closedThroughWeekId: WEEK,
    deloadWeekIds: [],
    ...overrides,
  });

  it("compares the north star for users in each group by that week", () => {
    const input: FounderMetricsInput = {
      ...emptyInput(),
      users: [user("a"), user("b"), user("c"), user("d")],
      weeks: [metWeek("a", WEEK, 1), metWeek("b", WEEK, 1), week("c", WEEK), week("d", WEEK)],
      friendships: [
        { uid: "a", friendUid: "b", since: new Date("2026-12-01T17:00:00Z") },
        { uid: "b", friendUid: "a", since: new Date("2026-12-01T17:00:00Z") },
        // Became friends the week after, so they don't count yet.
        { uid: "c", friendUid: "d", since: new Date("2026-12-22T17:00:00Z") },
        { uid: "d", friendUid: "c", since: new Date("2026-12-22T17:00:00Z") },
      ],
      crewMembers: [member("crew1", "a"), member("crew1", "c"), member("crew2", "d", "2026-12-22T17:00:00Z")],
      pledges: [pledge("a", { weeks: 2 }), pledge("b", { startWeekId: "2026-11-23", weeks: 2 })],
    };

    const { accountability } = computeFounderMetrics(input, WEEK);

    expect(accountability.withFriend).toEqual({ count: 2, total: 2, percent: 100 });
    expect(accountability.withoutFriend).toEqual({ count: 0, total: 2, percent: 0 });
    expect(accountability.inCrew).toEqual({ count: 1, total: 2, percent: 50 });
    expect(accountability.notInCrew).toEqual({ count: 1, total: 2, percent: 50 });
    // b's pledge ended the week before.
    expect(accountability.withPledge).toEqual({ count: 1, total: 1, percent: 100 });
    expect(accountability.withoutPledge).toEqual({ count: 1, total: 3, percent: 33.3 });
  });

  it("counts invited signups and compares the north star for invited users", () => {
    const signedUpThisWeek = { createdAt: new Date("2026-12-16T17:00:00Z"), officialStartWeekId: "2026-12-21" };
    const input: FounderMetricsInput = {
      ...emptyInput(),
      users: [
        user("invitedMet", { invitedByUid: "friend" }),
        user("invitedMissed", { invitedByUid: "friend" }),
        user("notInvited"),
        // New this week, so still in their practice week and not in the north star yet.
        user("newInvited", { ...signedUpThisWeek, invitedByUid: "friend" }),
        user("newNotInvited", signedUpThisWeek),
      ],
      weeks: [metWeek("invitedMet", WEEK, 1), week("invitedMissed", WEEK), metWeek("notInvited", WEEK, 1)],
    };

    const { accountability, referrals } = computeFounderMetrics(input, WEEK);

    expect(referrals.invitedUsers).toEqual({ count: 3, total: 5, percent: 60 });
    expect(referrals.newUsersInvited).toEqual({ count: 1, total: 2, percent: 50 });
    expect(accountability.invited).toEqual({ count: 1, total: 2, percent: 50 });
    expect(accountability.notInvited).toEqual({ count: 1, total: 1, percent: 100 });
  });

  it("counts crews, active crews and this week's Crew Workouts", () => {
    const input: FounderMetricsInput = {
      ...emptyInput(),
      users: [user("a"), user("b"), user("c"), user("d"), user("e")],
      workouts: [workout("a", WEEK), workout("b", WEEK), workout("d", WEEK), workout("e", WEEK)],
      crewMembers: [
        member("crew1", "a"),
        member("crew1", "b"),
        member("crew1", "c"),
        member("crew2", "d"),
        // Joined the week after, so crew2 had one member who worked out.
        member("crew2", "e", "2026-12-22T17:00:00Z"),
      ],
      crewWorkoutCompletions: [
        { crewId: "crew1", weekId: WEEK, uid: "a" },
        { crewId: "crew1", weekId: "2026-12-07", uid: "b" },
      ],
    };

    expect(computeFounderMetrics(input, WEEK).crews).toEqual({
      usersInCrew: { count: 4, total: 5, percent: 80 },
      crews: 2,
      activeCrews: 1,
      crewWorkoutsFinished: 1,
    });
  });

  it("counts nudges followed by a workout within 48 hours", () => {
    const sentAt = new Date("2026-12-15T12:00:00Z");
    const input: FounderMetricsInput = {
      ...emptyInput(),
      users: [user("a"), user("b"), user("c")],
      workouts: [workout("b", WEEK, "2026-12-16T10:00:00Z"), workout("c", WEEK, "2026-12-18T10:00:00Z")],
      nudges: [
        { nudgerUid: "a", memberUid: "b", weekId: WEEK, createdAt: sentAt },
        { nudgerUid: "a", memberUid: "c", weekId: WEEK, createdAt: sentAt },
        { nudgerUid: "a", memberUid: "b", weekId: "2026-12-07", createdAt: new Date("2026-12-08T12:00:00Z") },
      ],
    };

    expect(computeFounderMetrics(input, WEEK).nudges).toEqual({
      sent: 2,
      followedByWorkoutWithin48Hours: { count: 1, total: 2, percent: 50 },
    });
  });

  it("counts kept pledge weeks, leaving out open weeks and missed deload weeks", () => {
    const input: FounderMetricsInput = {
      ...emptyInput(),
      users: [user("a"), user("b"), user("c"), user("d")],
      pledges: [
        pledge("a", { daysByWeek: { [WEEK]: 3 } }),
        pledge("b", { daysByWeek: { [WEEK]: 1 } }),
        pledge("c", { deloadWeekIds: [WEEK] }),
        pledge("d", { closedThroughWeekId: "2026-12-07" }),
      ],
    };

    expect(computeFounderMetrics(input, WEEK).pledges).toEqual({
      usersWithActivePledge: 4,
      weeksKept: { count: 1, total: 2, percent: 50 },
    });
  });

  it("finds returning users and lowered weekly targets", () => {
    const input: FounderMetricsInput = {
      ...emptyInput(),
      users: [user("returning"), user("steady"), user("brandNew")],
      workouts: [
        workout("returning", "2026-11-23", "2026-11-25T19:00:00Z"),
        workout("returning", WEEK),
        workout("steady", "2026-12-07", "2026-12-08T17:00:00Z"),
        workout("steady", WEEK),
        workout("brandNew", WEEK),
      ],
      weeks: [
        week("steady", "2026-12-07", { weeklyTargetDays: 4 }),
        week("steady", WEEK, { weeklyTargetDays: 3 }),
        week("returning", "2026-12-07", { weeklyTargetDays: 3 }),
        week("returning", WEEK, { weeklyTargetDays: 5 }),
      ],
    };

    expect(computeFounderMetrics(input, WEEK).habits).toEqual({ returningUsers: 1, loweredWeeklyTarget: 1 });
  });
});

describe("computeFounderMetrics onboarding and recent activity", () => {
  const account = (uid: string, createdAt: string, lastActiveAt: string | null = null) => ({
    uid,
    createdAt: new Date(createdAt),
    lastActiveAt: lastActiveAt ? new Date(lastActiveAt) : null,
  });

  it("counts sign-in accounts that finished onboarding and ones that never did", () => {
    const input: FounderMetricsInput = {
      ...emptyInput(),
      users: [user("finished")],
      authAccounts: [
        account("finished", "2026-12-15T17:00:00Z"),
        account("quitThisWeek", "2026-12-16T17:00:00Z"),
        account("quitEarlier", "2026-12-08T17:00:00Z"),
        // Made after the week, so it doesn't count yet.
        account("later", "2026-12-22T17:00:00Z"),
      ],
    };

    expect(computeFounderMetrics(input, "2026-12-14").onboarding).toEqual({
      startedSignup: 2,
      finishedOnboarding: { count: 1, total: 2, percent: 50 },
      neverFinishedTotal: 2,
    });
  });

  it("counts users who opened the app in the 7 days before the report, with and without a workout", () => {
    const now = new Date("2026-12-21T17:00:00Z");
    const input: FounderMetricsInput = {
      ...emptyInput(),
      users: [user("trained"), user("browsed"), user("away")],
      authAccounts: [
        account("trained", "2026-11-25T17:00:00Z", "2026-12-20T17:00:00Z"),
        account("browsed", "2026-11-25T17:00:00Z", "2026-12-18T17:00:00Z"),
        account("away", "2026-11-25T17:00:00Z", "2026-12-10T17:00:00Z"),
      ],
      workouts: [{ uid: "trained", weekId: "2026-12-14", completedAt: new Date("2026-12-19T17:00:00Z") }],
    };

    expect(computeFounderMetrics(input, "2026-12-14", now).recentActivity).toEqual({
      measuredAt: "2026-12-21T17:00:00.000Z",
      openedApp: { count: 2, total: 3, percent: 66.7 },
      openedWithoutWorkout: 1,
    });
  });

  it("leaves recent activity out when no report time is given", () => {
    expect(computeFounderMetrics(emptyInput(), "2026-12-14").recentActivity).toBeNull();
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

describe("toDashboardRow", () => {
  const input = (): FounderMetricsInput => ({
    ...emptyInput(),
    users: [user("met"), user("missed")],
    weeks: [metWeek("met", "2026-12-14", 3), week("missed", "2026-12-14")],
  });

  it("flattens rates into percent, count and total columns", () => {
    const row = toDashboardRow(computeFounderMetrics(input(), "2026-12-14"));

    expect(row.week).toBe("2026-12-14");
    expect(row.totalUsers).toBe(2);
    expect(row).toMatchObject({ metTargetPct: 50, metTargetCount: 1, metTargetTotal: 2 });
    // Without a run time there is no recent activity, so those columns are empty.
    expect(row).toMatchObject({ openedAppPct: null, openedAppCount: null, openedWithoutWorkout: null });
  });

  it("leaves usernames out", () => {
    const row = toDashboardRow(computeFounderMetrics(input(), "2026-12-14"));

    expect(JSON.stringify(row)).not.toContain('"met"');
    expect(Object.values(row).every((value) => value === null || typeof value !== "object")).toBe(true);
  });
});
