import { FeedItemType, isCrewPost } from "@builtmode/shared/types/social";
import { Auth } from "firebase-admin/auth";
import { FieldValue, Firestore, Timestamp } from "firebase-admin/firestore";
import { addWeeks, subtractWeeks } from "../utils/time.js";
import { handleGetWeekId } from "../utils/weekId.js";

/**
 * Founder metrics for the closed beta: one report per BuiltMode week, saved to
 * founderMetrics/{weekId}. Only the Admin SDK can read that collection.
 *
 * Week IDs are Monday dates ("2026-12-14"), so comparing them as strings sorts them by date.
 */

export const FOUNDER_METRICS_COLLECTION = "founderMetrics";

/**
 * The founder's own and test accounts, left out so they don't skew the numbers.
 * Matched by username, ignoring case: update this if one of them changes their username.
 */
const EXCLUDED_USERNAMES = ["djcade32", "test.problem", "testuser99", "test.account", "j.doe", "john.doe"];

export const isExcludedUser = (username: string) => EXCLUDED_USERNAMES.includes(username.toLowerCase());

// Accounts that never finished onboarding have no home timezone, and the Monday job runs on Eastern time.
const REPORT_TIMEZONE = "America/New_York";
const DAY_MS = 24 * 3_600_000;

const RETENTION_WEEKS = [1, 2, 4, 8] as const;
const INTERVIEW_LOOKBACK_WEEKS = 4;

// Only the fields the report needs, so tests can build data by hand.
export type MetricsUser = {
  uid: string;
  username: string;
  createdAt: Date;
  homeTimezone: string;
  officialStartWeekId: string;
  weeklyTargetDays: number;
  /** Set when they signed up from a friend's invite link opened after installing the app. */
  invitedByUid?: string;
};

export type MetricsWeek = {
  uid: string;
  weekId: string;
  weeklyTargetDays: number;
  activeDaysThisWeek: number;
  metTargetThisWeek: boolean;
  streakWeeks: number;
  isDeloadWeek: boolean;
};

export type MetricsWorkout = { uid: string; weekId: string; completedAt: Date };
/** `since` is null on older friend docs saved without a date: those count as friends all along. */
export type MetricsFriendship = { uid: string; friendUid: string; since: Date | null };
export type MetricsFeedPost = { actorUid: string; weekId: string };
export type MetricsRespect = { uid: string; createdAt: Date };
/** Current crew members only: people who left a crew are not saved anywhere. */
export type MetricsCrewMember = { crewId: string; uid: string; joinedAt: Date };
export type MetricsCrewWorkoutCompletion = { crewId: string; weekId: string; uid: string };
export type MetricsNudge = { nudgerUid: string; memberUid: string; weekId: string; createdAt: Date };
/** Pledges ended early are deleted, so only running and finished pledges are here. */
export type MetricsPledge = {
  uid: string;
  startWeekId: string;
  weeks: number;
  timesPerWeek: number;
  /** How many days counted in each of the member's weeks. */
  daysByWeek: Record<string, number>;
  closedThroughWeekId: string | null;
  deloadWeekIds: string[];
};

/**
 * A Firebase Auth sign-in account. The profile in users/{uid} is only saved on the last onboarding
 * screen, so an account without one belongs to someone who quit onboarding.
 */
export type MetricsAuthAccount = {
  uid: string;
  createdAt: Date;
  /** Roughly the last time the app was open: Firebase refreshes the sign-in token about once an hour while it is. */
  lastActiveAt: Date | null;
};

export type FounderMetricsInput = {
  authAccounts: MetricsAuthAccount[];
  users: MetricsUser[];
  weeks: MetricsWeek[];
  workouts: MetricsWorkout[];
  friendships: MetricsFriendship[];
  feedPosts: MetricsFeedPost[];
  respects: MetricsRespect[];
  crewMembers: MetricsCrewMember[];
  crewWorkoutCompletions: MetricsCrewWorkoutCompletion[];
  nudges: MetricsNudge[];
  pledges: MetricsPledge[];
};

/** A count out of a total, with the percentage rounded to one decimal. Null when there is nobody to measure. */
export type Rate = { count: number; total: number; percent: number | null };

export type FounderMetrics = {
  weekId: string;
  growth: { totalUsers: number; newUsers: number };
  activation: { completedFirstWorkout: Rate; medianHoursToFirstWorkout: number | null };
  firstOfficialWeek: {
    logged3PlusDays: Rate;
    metTarget: Rate;
    metTargetByWeeklyTarget: Record<string, Rate>;
  };
  /** North star: users past their practice week who met their weekly target. Deload weeks are left out. */
  adherence: { metTarget: Rate; deloadUsers: number };
  streaks: { onThreePlusWeekStreak: Rate; averageStreakWeeks: number | null };
  engagement: { activeUsers: Rate; workouts: number; workoutsPerActiveUser: number | null };
  /** Users who logged a workout N weeks after the week they signed up. */
  retention: Record<string, Rate>;
  social: {
    usersWithFriend: Rate;
    friendships: number;
    feedPosts: number;
    respectsGiven: number;
    usersGivingRespect: Rate;
  };
  /**
   * The north star split by group, to see whether accountability features go with meeting targets.
   * A user is in a group only if they were in it by that week. Small groups are a hint, not proof.
   */
  accountability: {
    withFriend: Rate;
    withoutFriend: Rate;
    inCrew: Rate;
    notInCrew: Rate;
    withPledge: Rate;
    withoutPledge: Rate;
    invited: Rate;
    notInvited: Rate;
  };
  /**
   * Signups from a friend's invite link. This undercounts: an invite only counts
   * when the link is opened after the app is installed.
   */
  referrals: { invitedUsers: Rate; newUsersInvited: Rate };
  crews: {
    usersInCrew: Rate;
    crews: number;
    /** Crews where at least two members logged a workout this week. */
    activeCrews: number;
    crewWorkoutsFinished: number;
  };
  nudges: { sent: number; followedByWorkoutWithin48Hours: Rate };
  pledges: { usersWithActivePledge: number; weeksKept: Rate };
  habits: {
    /** Worked out this week after two or more weeks without a workout. */
    returningUsers: number;
    loweredWeeklyTarget: number;
  };
  /** Usernames grouped by how often they met their target over the last four official weeks. */
  interviewGroups: { highlyActive: string[]; inconsistent: string[]; inactive: string[] };
  /** Sign-in accounts made this week (Eastern time), and how many of them have finished onboarding since. */
  onboarding: { startedSignup: number; finishedOnboarding: Rate; neverFinishedTotal: number };
  /**
   * The 7 days before the report ran. Firebase keeps only each account's latest activity, so this is
   * only filled in for the newest week and is null when past weeks are filled in.
   */
  recentActivity: { measuredAt: string; openedApp: Rate; openedWithoutWorkout: number } | null;
};

const toRate = (count: number, total: number): Rate => ({
  count,
  total,
  percent: total === 0 ? null : Math.round((count / total) * 1000) / 10,
});

const roundToOneDecimal = (value: number) => Math.round(value * 10) / 10;

/** One week of the founder dashboard: flat columns of numbers, with no usernames. */
export type DashboardRow = Record<string, string | number | null>;

/** Turns a Rate into three columns, like metTargetPct, metTargetCount and metTargetTotal. */
const rateColumns = (name: string, rate: Rate | undefined): DashboardRow => ({
  [`${name}Pct`]: rate?.percent ?? null,
  [`${name}Count`]: rate?.count ?? null,
  [`${name}Total`]: rate?.total ?? null,
});

/** Flattens one week's report for the founder dashboard. Interview usernames are left out on purpose. */
export function toDashboardRow(metrics: FounderMetrics): DashboardRow {
  const { accountability, retention } = metrics;
  return {
    week: metrics.weekId,
    totalUsers: metrics.growth.totalUsers,
    newUsers: metrics.growth.newUsers,
    ...rateColumns("metTarget", metrics.adherence.metTarget),
    deloadUsers: metrics.adherence.deloadUsers,
    ...rateColumns("streak3", metrics.streaks.onThreePlusWeekStreak),
    averageStreakWeeks: metrics.streaks.averageStreakWeeks,
    ...rateColumns("activeUsers", metrics.engagement.activeUsers),
    workouts: metrics.engagement.workouts,
    workoutsPerActiveUser: metrics.engagement.workoutsPerActiveUser,
    ...rateColumns("firstWorkout", metrics.activation.completedFirstWorkout),
    medianHoursToFirstWorkout: metrics.activation.medianHoursToFirstWorkout,
    ...rateColumns("firstWeek3Days", metrics.firstOfficialWeek.logged3PlusDays),
    ...rateColumns("firstWeekMetTarget", metrics.firstOfficialWeek.metTarget),
    ...rateColumns("retentionWeek1", retention.week1),
    ...rateColumns("retentionWeek2", retention.week2),
    ...rateColumns("retentionWeek4", retention.week4),
    ...rateColumns("retentionWeek8", retention.week8),
    ...rateColumns("usersWithFriend", metrics.social.usersWithFriend),
    friendships: metrics.social.friendships,
    feedPosts: metrics.social.feedPosts,
    respectsGiven: metrics.social.respectsGiven,
    ...rateColumns("usersGivingRespect", metrics.social.usersGivingRespect),
    ...rateColumns("withFriend", accountability.withFriend),
    ...rateColumns("withoutFriend", accountability.withoutFriend),
    ...rateColumns("inCrew", accountability.inCrew),
    ...rateColumns("notInCrew", accountability.notInCrew),
    ...rateColumns("withPledge", accountability.withPledge),
    ...rateColumns("withoutPledge", accountability.withoutPledge),
    ...rateColumns("invited", accountability.invited),
    ...rateColumns("notInvited", accountability.notInvited),
    ...rateColumns("usersInCrew", metrics.crews.usersInCrew),
    crews: metrics.crews.crews,
    activeCrews: metrics.crews.activeCrews,
    crewWorkoutsFinished: metrics.crews.crewWorkoutsFinished,
    nudgesSent: metrics.nudges.sent,
    ...rateColumns("nudgesFollowed", metrics.nudges.followedByWorkoutWithin48Hours),
    usersWithActivePledge: metrics.pledges.usersWithActivePledge,
    ...rateColumns("pledgeWeeksKept", metrics.pledges.weeksKept),
    returningUsers: metrics.habits.returningUsers,
    loweredWeeklyTarget: metrics.habits.loweredWeeklyTarget,
    startedSignup: metrics.onboarding.startedSignup,
    ...rateColumns("finishedOnboarding", metrics.onboarding.finishedOnboarding),
    neverFinishedOnboarding: metrics.onboarding.neverFinishedTotal,
    ...rateColumns("invitedUsers", metrics.referrals.invitedUsers),
    ...rateColumns("newUsersInvited", metrics.referrals.newUsersInvited),
    // Only the newest week has these, since Firebase keeps just each account's latest activity.
    ...rateColumns("openedApp", metrics.recentActivity?.openedApp),
    openedWithoutWorkout: metrics.recentActivity?.openedWithoutWorkout ?? null,
  };
}

const average = (values: number[]) =>
  values.length === 0 ? null : roundToOneDecimal(values.reduce((sum, value) => sum + value, 0) / values.length);

const median = (values: number[]) => {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const value = sorted.length % 2 === 0 ? (sorted[middle - 1] + sorted[middle]) / 2 : sorted[middle];
  return roundToOneDecimal(value);
};

export const getSignupWeekId = (user: MetricsUser) => handleGetWeekId(user.createdAt, user.homeTimezone);

/**
 * Works out every metric for one finished week. Data from later weeks is ignored, except that
 * `recentActivity` is filled in from `now` when it is given.
 */
export function computeFounderMetrics(input: FounderMetricsInput, weekId: string, now?: Date): FounderMetrics {
  const users = input.users.filter((user) => getSignupWeekId(user) <= weekId);
  const userIds = new Set(users.map((user) => user.uid));
  // Users past their practice week. Inactive users stay in, so they count against the rates.
  const officialUsers = users.filter((user) => user.officialStartWeekId <= weekId);

  const weekFor = (uid: string, targetWeekId: string) =>
    input.weeks.find((week) => week.uid === uid && week.weekId === targetWeekId);

  const workouts = input.workouts.filter((workout) => userIds.has(workout.uid) && workout.weekId <= weekId);
  const workoutWeeksByUser = new Map<string, Set<string>>();
  for (const workout of workouts) {
    const weekIds = workoutWeeksByUser.get(workout.uid) ?? new Set<string>();
    weekIds.add(workout.weekId);
    workoutWeeksByUser.set(workout.uid, weekIds);
  }
  const workedOutIn = (uid: string, targetWeekId: string) => workoutWeeksByUser.get(uid)?.has(targetWeekId) ?? false;

  // Activation
  const hoursToFirstWorkout: number[] = [];
  for (const user of users) {
    const userWorkoutTimes = workouts.filter((workout) => workout.uid === user.uid).map((workout) => workout.completedAt.getTime());
    if (userWorkoutTimes.length === 0) continue;
    hoursToFirstWorkout.push((Math.min(...userWorkoutTimes) - user.createdAt.getTime()) / 3_600_000);
  }

  // First official week
  let logged3PlusDays = 0;
  let metTargetFirstWeek = 0;
  const byWeeklyTarget: Record<string, { met: number; total: number }> = {};
  for (const user of officialUsers) {
    const firstWeek = weekFor(user.uid, user.officialStartWeekId);
    const target = String(firstWeek?.weeklyTargetDays ?? user.weeklyTargetDays);
    const met = firstWeek?.metTargetThisWeek ?? false;

    if ((firstWeek?.activeDaysThisWeek ?? 0) >= 3) logged3PlusDays += 1;
    if (met) metTargetFirstWeek += 1;

    byWeeklyTarget[target] ??= { met: 0, total: 0 };
    byWeeklyTarget[target].total += 1;
    if (met) byWeeklyTarget[target].met += 1;
  }
  const metTargetByWeeklyTarget: Record<string, Rate> = {};
  for (const [target, { met, total }] of Object.entries(byWeeklyTarget)) {
    metTargetByWeeklyTarget[target] = toRate(met, total);
  }

  // Adherence and streaks for this week
  let deloadUsers = 0;
  let metTargetThisWeek = 0;
  let onThreePlusWeekStreak = 0;
  const streakLengths: number[] = [];
  // Who counts toward the north star this week, and whether they met their target.
  const measuredUsers: { uid: string; met: boolean }[] = [];
  for (const user of officialUsers) {
    const week = weekFor(user.uid, weekId);
    if (week?.isDeloadWeek) {
      deloadUsers += 1;
      continue;
    }
    measuredUsers.push({ uid: user.uid, met: week?.metTargetThisWeek ?? false });
    if (week?.metTargetThisWeek) metTargetThisWeek += 1;
    const streakWeeks = week?.streakWeeks ?? 0;
    if (streakWeeks >= 3) onThreePlusWeekStreak += 1;
    streakLengths.push(streakWeeks);
  }
  const adherenceTotal = officialUsers.length - deloadUsers;

  // Engagement
  const thisWeeksWorkouts = workouts.filter((workout) => workout.weekId === weekId);
  const activeUsers = new Set(thisWeeksWorkouts.map((workout) => workout.uid)).size;

  // Retention
  const retention: Record<string, Rate> = {};
  for (const weeksLater of RETENTION_WEEKS) {
    const measurable = users.filter((user) => addWeeks(getSignupWeekId(user), weeksLater) <= weekId);
    const retained = measurable.filter((user) => workedOutIn(user.uid, addWeeks(getSignupWeekId(user), weeksLater)));
    retention[`week${weeksLater}`] = toRate(retained.length, measurable.length);
  }

  // Social. Both friends hold a friend doc, so each friendship is counted once by its sorted pair.
  const friendships = input.friendships.filter(({ uid, friendUid }) => userIds.has(uid) && userIds.has(friendUid));
  const usersWithFriend = new Set(friendships.map((friendship) => friendship.uid)).size;
  const friendshipPairs = new Set(friendships.map(({ uid, friendUid }) => [uid, friendUid].sort().join("_"))).size;
  const timezoneByUser = new Map(users.map((user) => [user.uid, user.homeTimezone]));
  const thisWeeksRespects = input.respects.filter((respect) => {
    const timezone = timezoneByUser.get(respect.uid);
    return timezone !== undefined && handleGetWeekId(respect.createdAt, timezone) === weekId;
  });
  const feedPosts = input.feedPosts.filter((post) => post.weekId === weekId && userIds.has(post.actorUid)).length;

  // A date's week in this user's home timezone.
  const userWeekOf = (uid: string, date: Date) => handleGetWeekId(date, timezoneByUser.get(uid)!);

  // Accountability groups, as they stood by the end of this week.
  const usersWithFriendByNow = new Set(
    friendships.filter(({ uid, since }) => !since || userWeekOf(uid, since) <= weekId).map(({ uid }) => uid),
  );
  const crewMembers = input.crewMembers.filter(
    (member) => userIds.has(member.uid) && userWeekOf(member.uid, member.joinedAt) <= weekId,
  );
  const usersInCrew = new Set(crewMembers.map((member) => member.uid));
  const activePledges = input.pledges.filter(
    (pledge) => userIds.has(pledge.uid) && pledge.startWeekId <= weekId && weekId < addWeeks(pledge.startWeekId, pledge.weeks),
  );
  const usersWithPledge = new Set(activePledges.map((pledge) => pledge.uid));
  const invitedUids = new Set(users.filter((user) => user.invitedByUid).map((user) => user.uid));
  const newUsers = users.filter((user) => getSignupWeekId(user) === weekId);

  const adherenceWhere = (inGroup: (uid: string) => boolean) => {
    const group = measuredUsers.filter(({ uid }) => inGroup(uid));
    return toRate(group.filter(({ met }) => met).length, group.length);
  };

  // Crews
  const membersByCrew = new Map<string, string[]>();
  for (const member of crewMembers) {
    membersByCrew.set(member.crewId, [...(membersByCrew.get(member.crewId) ?? []), member.uid]);
  }
  const activeCrews = [...membersByCrew.values()].filter(
    (memberUids) => memberUids.filter((uid) => workedOutIn(uid, weekId)).length >= 2,
  ).length;
  const crewWorkoutsFinished = input.crewWorkoutCompletions.filter(
    (completion) => completion.weekId === weekId && userIds.has(completion.uid),
  ).length;

  // Nudges. The 48 hours may run into next week, so this looks at every workout.
  const nudges = input.nudges.filter((nudge) => nudge.weekId === weekId && userIds.has(nudge.memberUid));
  const followedNudges = nudges.filter((nudge) => {
    const sentAt = nudge.createdAt.getTime();
    return input.workouts.some((workout) => {
      const completedAt = workout.completedAt.getTime();
      return workout.uid === nudge.memberUid && completedAt > sentAt && completedAt <= sentAt + 48 * 3_600_000;
    });
  });

  // Pledges. A closed week counts unless it was a deload week the member didn't keep, as in the app.
  let pledgeWeeksKept = 0;
  let pledgeWeeksCounted = 0;
  for (const pledge of activePledges) {
    if (!pledge.closedThroughWeekId || weekId > pledge.closedThroughWeekId) continue;
    const kept = (pledge.daysByWeek[weekId] ?? 0) >= pledge.timesPerWeek;
    if (pledge.deloadWeekIds.includes(weekId) && !kept) continue;
    pledgeWeeksCounted += 1;
    if (kept) pledgeWeeksKept += 1;
  }

  // Habits
  const oneWeekAgo = subtractWeeks(weekId, 1);
  const twoWeeksAgo = subtractWeeks(weekId, 2);
  const returningUsers = users.filter((user) => {
    const workedOutBefore = [...(workoutWeeksByUser.get(user.uid) ?? [])].some((id) => id < twoWeeksAgo);
    return workedOutIn(user.uid, weekId) && !workedOutIn(user.uid, oneWeekAgo) && !workedOutIn(user.uid, twoWeeksAgo) && workedOutBefore;
  }).length;
  const loweredWeeklyTarget = users.filter((user) => {
    const thisWeek = weekFor(user.uid, weekId)?.weeklyTargetDays ?? 0;
    const lastWeek = weekFor(user.uid, oneWeekAgo)?.weeklyTargetDays ?? 0;
    return thisWeek > 0 && lastWeek > 0 && thisWeek < lastWeek;
  }).length;

  // Interview groups
  const interviewGroups: FounderMetrics["interviewGroups"] = { highlyActive: [], inconsistent: [], inactive: [] };
  for (const user of officialUsers) {
    let measuredWeeks = 0;
    let metWeeks = 0;
    for (let index = 0; index < INTERVIEW_LOOKBACK_WEEKS; index += 1) {
      const lookbackWeekId = subtractWeeks(weekId, index);
      if (lookbackWeekId < user.officialStartWeekId) break;
      const week = weekFor(user.uid, lookbackWeekId);
      if (week?.isDeloadWeek) continue;
      measuredWeeks += 1;
      if (week?.metTargetThisWeek) metWeeks += 1;
    }
    if (measuredWeeks === 0) continue;

    const share = metWeeks / measuredWeeks;
    if (share >= 0.75) interviewGroups.highlyActive.push(user.username);
    else if (share > 0) interviewGroups.inconsistent.push(user.username);
    else interviewGroups.inactive.push(user.username);
  }

  return {
    weekId,
    growth: {
      totalUsers: users.length,
      newUsers: newUsers.length,
    },
    activation: {
      completedFirstWorkout: toRate(hoursToFirstWorkout.length, users.length),
      medianHoursToFirstWorkout: median(hoursToFirstWorkout),
    },
    firstOfficialWeek: {
      logged3PlusDays: toRate(logged3PlusDays, officialUsers.length),
      metTarget: toRate(metTargetFirstWeek, officialUsers.length),
      metTargetByWeeklyTarget,
    },
    adherence: { metTarget: toRate(metTargetThisWeek, adherenceTotal), deloadUsers },
    streaks: {
      onThreePlusWeekStreak: toRate(onThreePlusWeekStreak, adherenceTotal),
      averageStreakWeeks: average(streakLengths),
    },
    engagement: {
      activeUsers: toRate(activeUsers, users.length),
      workouts: thisWeeksWorkouts.length,
      workoutsPerActiveUser: activeUsers === 0 ? null : roundToOneDecimal(thisWeeksWorkouts.length / activeUsers),
    },
    retention,
    social: {
      usersWithFriend: toRate(usersWithFriend, users.length),
      friendships: friendshipPairs,
      feedPosts,
      respectsGiven: thisWeeksRespects.length,
      usersGivingRespect: toRate(new Set(thisWeeksRespects.map((respect) => respect.uid)).size, users.length),
    },
    accountability: {
      withFriend: adherenceWhere((uid) => usersWithFriendByNow.has(uid)),
      withoutFriend: adherenceWhere((uid) => !usersWithFriendByNow.has(uid)),
      inCrew: adherenceWhere((uid) => usersInCrew.has(uid)),
      notInCrew: adherenceWhere((uid) => !usersInCrew.has(uid)),
      withPledge: adherenceWhere((uid) => usersWithPledge.has(uid)),
      withoutPledge: adherenceWhere((uid) => !usersWithPledge.has(uid)),
      invited: adherenceWhere((uid) => invitedUids.has(uid)),
      notInvited: adherenceWhere((uid) => !invitedUids.has(uid)),
    },
    referrals: {
      invitedUsers: toRate(invitedUids.size, users.length),
      newUsersInvited: toRate(newUsers.filter((user) => invitedUids.has(user.uid)).length, newUsers.length),
    },
    crews: {
      usersInCrew: toRate(usersInCrew.size, users.length),
      crews: membersByCrew.size,
      activeCrews,
      crewWorkoutsFinished,
    },
    nudges: { sent: nudges.length, followedByWorkoutWithin48Hours: toRate(followedNudges.length, nudges.length) },
    pledges: { usersWithActivePledge: usersWithPledge.size, weeksKept: toRate(pledgeWeeksKept, pledgeWeeksCounted) },
    habits: { returningUsers, loweredWeeklyTarget },
    interviewGroups,
    onboarding: computeOnboarding(input, weekId),
    recentActivity: now ? computeRecentActivity(input, users, now) : null,
  };
}

function computeOnboarding(input: FounderMetricsInput, weekId: string): FounderMetrics["onboarding"] {
  // Any profile counts, even one saved after this week: it shows they finished eventually.
  const profileIds = new Set(input.users.map((user) => user.uid));
  const accountsSoFar = input.authAccounts.filter((account) => handleGetWeekId(account.createdAt, REPORT_TIMEZONE) <= weekId);
  const startedThisWeek = accountsSoFar.filter((account) => handleGetWeekId(account.createdAt, REPORT_TIMEZONE) === weekId);

  return {
    startedSignup: startedThisWeek.length,
    finishedOnboarding: toRate(startedThisWeek.filter((account) => profileIds.has(account.uid)).length, startedThisWeek.length),
    neverFinishedTotal: accountsSoFar.filter((account) => !profileIds.has(account.uid)).length,
  };
}

function computeRecentActivity(input: FounderMetricsInput, users: MetricsUser[], now: Date): FounderMetrics["recentActivity"] {
  const since = now.getTime() - 7 * DAY_MS;
  const isRecent = (date: Date | null) => date !== null && date.getTime() > since && date.getTime() <= now.getTime();

  const lastActiveByUser = new Map(input.authAccounts.map((account) => [account.uid, account.lastActiveAt]));
  const opened = users.filter((user) => isRecent(lastActiveByUser.get(user.uid) ?? null));
  const workedOut = new Set(input.workouts.filter((workout) => isRecent(workout.completedAt)).map((workout) => workout.uid));

  return {
    measuredAt: now.toISOString(),
    openedApp: toRate(opened.length, users.length),
    openedWithoutWorkout: opened.filter((user) => !workedOut.has(user.uid)).length,
  };
}

const toDate = (value: unknown): Date | null => (value instanceof Timestamp ? value.toDate() : null);

/**
 * Reads everything the report needs. This reads whole collections, which is cheap for a beta
 * of a few dozen users; revisit it once BuiltMode reaches about 1,000 users.
 */
export async function loadFounderMetricsInput(db: Firestore, auth: Auth): Promise<FounderMetricsInput> {
  const [usersSnap, weeksSnap, workoutsSnap, friendsSnap, feedSnap, respectsSnap, crewsSnap, nudgesSnap, pledgesSnap] =
    await Promise.all([
      db.collection("users").get(),
      db.collection("userWeekAggregates").get(),
      db.collection("workouts").get(),
      db.collectionGroup("friends").get(),
      db.collection("feedItems").get(),
      db.collectionGroup("respects").get(),
      db.collection("crews").get(),
      db.collection("crewNudges").get(),
      db.collection("crewPledges").get(),
    ]);

  const users: MetricsUser[] = [];
  const excludedUids = new Set<string>();
  for (const doc of usersSnap.docs) {
    const data = doc.data();
    const createdAt = toDate(data.createdAt);
    // Skip half-made profiles that never finished onboarding.
    if (!createdAt || !data.homeTimezone || !data.officialStartWeekId) continue;
    const username: string = data.username ?? doc.id;
    // Leaving them out here also drops their friendships, posts and respects, which only count known users.
    if (isExcludedUser(username)) {
      excludedUids.add(doc.id);
      continue;
    }
    users.push({
      uid: doc.id,
      username,
      createdAt,
      homeTimezone: data.homeTimezone,
      officialStartWeekId: data.officialStartWeekId,
      weeklyTargetDays: data.weeklyTargetDays ?? 0,
      ...(data.invitedByUid && { invitedByUid: data.invitedByUid }),
    });
  }

  const weeks: MetricsWeek[] = weeksSnap.docs.map((doc) => {
    const data = doc.data();
    return {
      uid: data.uid,
      weekId: data.weekId,
      weeklyTargetDays: data.weeklyTargetDays ?? 0,
      activeDaysThisWeek: data.activeDaysThisWeek ?? 0,
      metTargetThisWeek: data.metTargetThisWeek === true,
      streakWeeks: data.streakWeeks ?? 0,
      isDeloadWeek: data.isDeloadWeek === true,
    };
  });

  const workouts: MetricsWorkout[] = [];
  for (const doc of workoutsSnap.docs) {
    const data = doc.data();
    const completedAt = toDate(data.completedAt);
    // Older workouts have no status, and they all count as completed.
    if (data.status === "voided" || !completedAt || !data.uid || !data.weekId) continue;
    workouts.push({ uid: data.uid, weekId: data.weekId, completedAt });
  }

  // users/{uid}/friends/{friendUid}: the doc exists only while the two are friends.
  const friendships: MetricsFriendship[] = friendsSnap.docs
    .filter((doc) => doc.ref.parent.parent?.parent.id === "users")
    .map((doc) => ({ uid: doc.ref.parent.parent!.id, friendUid: doc.id, since: toDate(doc.get("createdAt")) }));

  // Crew posts are written by the crew, not a member, so they are left out.
  const feedPosts: MetricsFeedPost[] = feedSnap.docs
    .map((doc) => doc.data())
    .filter((data) => data.actorUid && data.weekId && !isCrewPost(data.type as FeedItemType))
    .map((data) => ({ actorUid: data.actorUid, weekId: data.weekId }));

  // feedItems/{postId}/respects/{uid}
  const respects: MetricsRespect[] = [];
  for (const doc of respectsSnap.docs) {
    const createdAt = toDate(doc.get("createdAt"));
    if (doc.ref.parent.parent?.parent.id !== "feedItems" || !createdAt) continue;
    respects.push({ uid: doc.id, createdAt });
  }

  const crewMembers: MetricsCrewMember[] = [];
  for (const doc of crewsSnap.docs) {
    const members: Record<string, { joinedAt?: unknown }> = doc.get("members") ?? {};
    for (const [uid, member] of Object.entries(members)) {
      const joinedAt = toDate(member.joinedAt);
      if (joinedAt) crewMembers.push({ crewId: doc.id, uid, joinedAt });
    }
  }

  // crews/{crewId}/workouts/{weekId}, read crew by crew: a collection group query on "workouts"
  // would also read every saved workout.
  const crewWorkoutSnaps = await Promise.all(crewsSnap.docs.map((doc) => doc.ref.collection("workouts").get()));
  const crewWorkoutCompletions: MetricsCrewWorkoutCompletion[] = crewWorkoutSnaps.flatMap((snap) =>
    snap.docs.flatMap((doc) => {
      const completions: Record<string, unknown> = doc.get("completions") ?? {};
      return Object.keys(completions).map((uid) => ({ crewId: doc.get("crewId") ?? "", weekId: doc.id, uid }));
    }),
  );

  const nudges: MetricsNudge[] = [];
  for (const doc of nudgesSnap.docs) {
    const data = doc.data();
    const createdAt = toDate(data.createdAt);
    if (createdAt && data.memberUid && data.weekId) {
      nudges.push({ nudgerUid: data.nudgerUid, memberUid: data.memberUid, weekId: data.weekId, createdAt });
    }
  }

  const pledges: MetricsPledge[] = pledgesSnap.docs.map((doc) => {
    const data = doc.data();
    const days: Record<string, string[]> = data.days ?? {};
    return {
      uid: data.uid,
      startWeekId: data.startWeekId,
      weeks: data.weeks ?? 0,
      timesPerWeek: data.timesPerWeek ?? 0,
      daysByWeek: Object.fromEntries(Object.entries(days).map(([id, dayKeys]) => [id, dayKeys.length])),
      closedThroughWeekId: data.closedThroughWeekId ?? null,
      deloadWeekIds: data.deloadWeekIds ?? [],
    };
  });

  const authAccounts = (await listAuthAccounts(auth)).filter((account) => !excludedUids.has(account.uid));

  return {
    authAccounts,
    users,
    weeks,
    workouts,
    friendships,
    feedPosts,
    respects,
    crewMembers,
    crewWorkoutCompletions,
    nudges,
    pledges,
  };
}

async function listAuthAccounts(auth: Auth): Promise<MetricsAuthAccount[]> {
  const accounts: MetricsAuthAccount[] = [];
  let pageToken: string | undefined;
  do {
    const page = await auth.listUsers(1000, pageToken);
    for (const record of page.users) {
      const { creationTime, lastRefreshTime, lastSignInTime } = record.metadata;
      // Whichever is later: signing in again also counts as opening the app.
      const activityTimes = [lastRefreshTime, lastSignInTime].filter((time): time is string => !!time).map((time) => new Date(time).getTime());
      accounts.push({
        uid: record.uid,
        createdAt: new Date(creationTime),
        lastActiveAt: activityTimes.length > 0 ? new Date(Math.max(...activityTimes)) : null,
      });
    }
    pageToken = page.pageToken;
  } while (pageToken);
  return accounts;
}

/** Saves one week's report, replacing any earlier report for that week. */
export async function saveFounderMetrics(db: Firestore, metrics: FounderMetrics): Promise<void> {
  await db.collection(FOUNDER_METRICS_COLLECTION).doc(metrics.weekId).set({
    ...metrics,
    generatedAt: FieldValue.serverTimestamp(),
  });
}

/** The BuiltMode week that most recently ended, using Eastern time for the Monday reset. */
export const getLastFinishedWeekId = (now: Date) => subtractWeeks(handleGetWeekId(now, REPORT_TIMEZONE), 1);
