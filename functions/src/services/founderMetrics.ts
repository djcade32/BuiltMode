import { FeedItemType, isCrewPost } from "@builtmode/shared/types/social";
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
export type MetricsFriendship = { uid: string; friendUid: string };
export type MetricsFeedPost = { actorUid: string; weekId: string };
export type MetricsRespect = { uid: string; createdAt: Date };

export type FounderMetricsInput = {
  users: MetricsUser[];
  weeks: MetricsWeek[];
  workouts: MetricsWorkout[];
  friendships: MetricsFriendship[];
  feedPosts: MetricsFeedPost[];
  respects: MetricsRespect[];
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
  /** Usernames grouped by how often they met their target over the last four official weeks. */
  interviewGroups: { highlyActive: string[]; inconsistent: string[]; inactive: string[] };
};

const toRate = (count: number, total: number): Rate => ({
  count,
  total,
  percent: total === 0 ? null : Math.round((count / total) * 1000) / 10,
});

const roundToOneDecimal = (value: number) => Math.round(value * 10) / 10;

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

/** Works out every metric for one finished week. Data from later weeks is ignored. */
export function computeFounderMetrics(input: FounderMetricsInput, weekId: string): FounderMetrics {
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
  for (const user of officialUsers) {
    const week = weekFor(user.uid, weekId);
    if (week?.isDeloadWeek) {
      deloadUsers += 1;
      continue;
    }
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
      newUsers: users.filter((user) => getSignupWeekId(user) === weekId).length,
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
    interviewGroups,
  };
}

const toDate = (value: unknown): Date | null => (value instanceof Timestamp ? value.toDate() : null);

/**
 * Reads everything the report needs. This reads whole collections, which is cheap for a beta
 * of a few dozen users; revisit it once BuiltMode reaches about 1,000 users.
 */
export async function loadFounderMetricsInput(db: Firestore): Promise<FounderMetricsInput> {
  const [usersSnap, weeksSnap, workoutsSnap, friendsSnap, feedSnap, respectsSnap] = await Promise.all([
    db.collection("users").get(),
    db.collection("userWeekAggregates").get(),
    db.collection("workouts").get(),
    db.collectionGroup("friends").get(),
    db.collection("feedItems").get(),
    db.collectionGroup("respects").get(),
  ]);

  const users: MetricsUser[] = [];
  for (const doc of usersSnap.docs) {
    const data = doc.data();
    const createdAt = toDate(data.createdAt);
    // Skip half-made profiles that never finished onboarding.
    if (!createdAt || !data.homeTimezone || !data.officialStartWeekId) continue;
    const username: string = data.username ?? doc.id;
    // Leaving them out here also drops their friendships, posts and respects, which only count known users.
    if (isExcludedUser(username)) continue;
    users.push({
      uid: doc.id,
      username,
      createdAt,
      homeTimezone: data.homeTimezone,
      officialStartWeekId: data.officialStartWeekId,
      weeklyTargetDays: data.weeklyTargetDays ?? 0,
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
    .map((doc) => ({ uid: doc.ref.parent.parent!.id, friendUid: doc.id }));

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

  return { users, weeks, workouts, friendships, feedPosts, respects };
}

/** Saves one week's report, replacing any earlier report for that week. */
export async function saveFounderMetrics(db: Firestore, metrics: FounderMetrics): Promise<void> {
  await db.collection(FOUNDER_METRICS_COLLECTION).doc(metrics.weekId).set({
    ...metrics,
    generatedAt: FieldValue.serverTimestamp(),
  });
}

/** The BuiltMode week that most recently ended, using Eastern time for the Monday reset. */
export const getLastFinishedWeekId = (now: Date) => subtractWeeks(handleGetWeekId(now, "America/New_York"), 1);
