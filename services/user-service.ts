import dayjs from "@/lib/dayjs";
import { auth, db, functions } from "@/lib/firebase";
import { handleGetWeekId } from "@/lib/utils/weekId";
import { getDemoProgress, isDemoMode } from "@/services/workout-service";
import {
  CreateUserProfileRequest,
  CreateUserProfileResponse,
  Goal,
  LeaderboardEntry,
  Metrics,
  PublicProfile,
  UpdateHomeTimezoneRequest,
  UpdateHomeTimezoneResponse,
  User,
  UserMonthAggregate,
  UserStats,
  UserWeekAggregate,
  WeeklyTargetDays,
} from "@builtmode/shared";

import { httpsCallable } from "firebase/functions";

import { uploadImageAsync } from "@/lib/firestorage";
import { firestoreTimestamp, firestoreTimestampV2 } from "@/packages/shared/src/types/firestore";
import {
  collection,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  where,
} from "firebase/firestore";

/** Demo numbers replace only the signed-in user's own, never a friend's. */
const shouldShowDemoNumbers = (uid: string) => isDemoMode && auth.currentUser?.uid === uid;

/** Puts the demo numbers on this week, and the starting score on last week. Other weeks are unchanged. */
const withDemoWeek = (week: UserWeekAggregate): UserWeekAggregate => {
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const { activeDaysThisWeek, weeklyTargetDays, streakWeeks, modeScore, lastWeekModeScore } = getDemoProgress();

  if (week.weekId === handleGetWeekId(new Date(), timezone)) {
    const metTargetThisWeek = activeDaysThisWeek >= weeklyTargetDays;
    return { ...week, activeDaysThisWeek, weeklyTargetDays, streakWeeks, modeScore, metTargetThisWeek };
  }
  if (week.weekId === handleGetWeekId(dayjs().subtract(7, "days").toDate(), timezone)) {
    return { ...week, modeScore: lastWeekModeScore };
  }
  return week;
};

const withDemoStats = (stats: UserStats): UserStats => {
  const { streakWeeks, modeScore } = getDemoProgress();
  return {
    ...stats,
    modeScore,
    currentWeekStreak: streakWeeks,
    bestWeekStreak: Math.max(stats.bestWeekStreak, streakWeeks),
  };
};

export const checkForUserProfile = async (
  uid: string,
  source: "default" | "server" = "default",
): Promise<User | undefined> => {
  try {
    const userDocRef = doc(db, `users/${uid}`);
    const userSnap = await (source === "server" ? getDocFromServer(userDocRef) : getDoc(userDocRef));

    if (!userSnap.exists()) {
      return undefined;
    }

    const data = userSnap.data();

    // Treat incomplete legacy profiles as invalid until backfill is run.
    if (
      typeof data.uid !== "string" ||
      typeof data.displayName !== "string" ||
      typeof data.homeTimezone !== "string" ||
      typeof data.goal !== "string" ||
      typeof data.officialStartWeekId !== "string" ||
      typeof data.username !== "string" ||
      typeof data.usernameLower !== "string" ||
      typeof data.weeklyTargetDays !== "number"
    ) {
      return undefined;
    }

    const createdAt = data.createdAt;
    const updatedAt = data.updatedAt;
    const homeTimezoneSetAt = data.homeTimezoneSetAt;
    const homeTimezoneUpdatedAt = data.homeTimezoneUpdatedAt ?? "";

    // Required timestamp fields must be present and valid
    if (!createdAt || !updatedAt || !homeTimezoneSetAt) {
      return undefined;
    }

    const builtUser: User = {
      uid: data.uid,
      createdAt,
      displayName: data.displayName,
      homeTimezone: data.homeTimezone,
      pendingHomeTimezone: data.pendingHomeTimezone ?? null,
      pendingHomeTimezoneStartsAt: data.pendingHomeTimezoneStartsAt ?? null,
      pendingHomeTimezoneWeekId: data.pendingHomeTimezoneWeekId ?? null,
      goal: data.goal as Goal,
      metrics: data.metrics ?? undefined,
      homeTimezoneSetAt,
      homeTimezoneUpdatedAt,
      officialStartWeekId: data.officialStartWeekId,
      officialWeekStatus: data.officialWeekStatus,
      currentWeekId: data.currentWeekId,
      officialStartAt: data.officialStartAt,
      updatedAt,
      username: data.username,
      usernameLower: data.usernameLower,
      weeklyTargetDays: data.weeklyTargetDays as WeeklyTargetDays,
      avatarUrl: typeof data.avatarUrl === "string" ? data.avatarUrl : "",
      pendingWeeklyTargetDays: data.pendingWeeklyTargetDays as WeeklyTargetDays,
      pendingWeeklyTargetStartsAt: data.pendingWeeklyTargetStartsAt,
      pendingDeloadWeekStartsAt: data.pendingDeloadWeekStartsAt,
      lastDeloadWeekStartedAt: data.lastDeloadWeekStartedAt,
    };

    return builtUser;
  } catch (error) {
    throw error;
  }
};

export const isUsernameAvailable = async (username: string): Promise<boolean> => {
  try {
    const usernameDoc = doc(db, `usernames/${username.trim().toLowerCase()}`);
    return !(await getDoc(usernameDoc)).exists();
  } catch (error: any) {
    throw error;
  }
};

/**
 * The function `createUserProfile` creates a user profile by calling a Firebase Cloud Function with
 * the provided user data.
 * @param {CreateUserProfileRequest} user - The `user` parameter in the `createUserProfile` function is
 * of type `CreateUserProfileRequest`. This likely contains the data needed to create a user profile,
 * such as user information like name, email, etc.
 * @returns The function `createUserProfile` is returning a Promise that resolves with a
 * `CreateUserProfileResponse` object.
 */
export const createUserProfile = async (user: CreateUserProfileRequest): Promise<CreateUserProfileResponse> => {
  try {
    const createUserProfileFunction = httpsCallable<CreateUserProfileRequest, CreateUserProfileResponse>(
      functions,
      "createUserProfile",
    );

    const userResponse = await createUserProfileFunction(user);
    return userResponse.data;
  } catch (error: any) {
    throw error;
  }
};

/** The days in a week the user logged a workout, as YYYY-MM-DD. */
export const fetchActiveDateKeys = async ({
  params: { uid, weekId },
}: {
  params: { uid: string; weekId: string };
}): Promise<string[]> => {
  const days = collection(db, "userWeekDays", `${uid}_${weekId}`, "days");
  const snapshot = await getDocs(query(days, where("uid", "==", uid)));
  return snapshot.docs.map((day) => day.id);
};

export const fetchUserWeekAggregate = async ({
  params,
}: {
  params: { uid: string; weekId: string };
}): Promise<UserWeekAggregate | null> => {
  const { uid, weekId } = params;
  try {
    const docId = `${uid}_${weekId}`;
    const weekAggregateDoc = doc(db, `userWeekAggregates/${docId}`);
    const snapshot = await getDoc(weekAggregateDoc);
    if (!snapshot.exists()) {
      return null;
    }

    const week = snapshot.data() as UserWeekAggregate;
    return shouldShowDemoNumbers(uid) ? withDemoWeek(week) : week;
  } catch (error: any) {
    throw error;
  }
};

export const fetchUserMonthAggregate = async ({
  params,
}: {
  params: { uid: string; monthId: string };
}): Promise<UserMonthAggregate | null> => {
  const { uid, monthId } = params;
  try {
    const docId = `${uid}_${monthId}`;
    const monthAggregateDoc = doc(db, `userMonthAggregates/${docId}`);
    const snapshot = await getDoc(monthAggregateDoc);
    if (!snapshot.exists()) {
      return null;
    }

    return snapshot.data() as UserMonthAggregate;
  } catch (error: any) {
    throw error;
  }
};

/**
 * The user's week aggregates from `startWeekId` through `endWeekId` (inclusive), oldest first.
 * Pass `startWeekId: null` for every week. Needs the userWeekAggregates index in firestore.indexes.json.
 */
export const fetchUserWeekAggregatesInRange = async ({
  params,
}: {
  params: { uid: string; startWeekId: string | null; endWeekId: string };
}): Promise<UserWeekAggregate[]> => {
  const { uid, startWeekId, endWeekId } = params;
  const snapshot = await getDocs(
    query(
      collection(db, "userWeekAggregates"),
      where("uid", "==", uid),
      ...(startWeekId ? [where("weekId", ">=", startWeekId)] : []),
      where("weekId", "<=", endWeekId),
      orderBy("weekId", "asc"),
    ),
  );
  return snapshot.docs.map((week) => week.data() as UserWeekAggregate);
};

/**
 * The user's month aggregates from `startMonthId` through `endMonthId` (inclusive), oldest first.
 * Pass `startMonthId: null` for every month. Needs the userMonthAggregates index in firestore.indexes.json.
 */
export const fetchUserMonthAggregatesInRange = async ({
  params,
}: {
  params: { uid: string; startMonthId: string | null; endMonthId: string };
}): Promise<UserMonthAggregate[]> => {
  const { uid, startMonthId, endMonthId } = params;
  const snapshot = await getDocs(
    query(
      collection(db, "userMonthAggregates"),
      where("uid", "==", uid),
      ...(startMonthId ? [where("monthId", ">=", startMonthId)] : []),
      where("monthId", "<=", endMonthId),
      orderBy("monthId", "asc"),
    ),
  );
  return snapshot.docs.map((month) => month.data() as UserMonthAggregate);
};

export const fetchUserStats = async ({ params }: { params: { uid: string } }): Promise<UserStats | null> => {
  const { uid } = params;

  try {
    const userStatsDoc = doc(db, `userStats/${uid}`);
    const snapshot = await getDoc(userStatsDoc);
    if (!snapshot.exists()) {
      return null;
    }

    const stats = snapshot.data() as UserStats;
    return shouldShowDemoNumbers(uid) ? withDemoStats(stats) : stats;
  } catch (error: any) {
    console.error("error: ", error);
    throw error;
  }
};

/** Saves the Sunday planning reminder choice for the account and returns the saved value. */
export const setWeeklyPlanReminder = async (enabled: boolean): Promise<boolean> => {
  const updateWeeklyPlanReminder = httpsCallable<{ enabled: boolean }, { enabled: boolean }>(
    functions,
    "updateWeeklyPlanReminder",
  );
  return (await updateWeeklyPlanReminder({ enabled })).data.enabled;
};

/** Saves the weekly crew recap choice for the account and returns the saved value. */
export const setCrewRecap = async (enabled: boolean): Promise<boolean> => {
  const updateCrewRecap = httpsCallable<{ enabled: boolean }, { enabled: boolean }>(functions, "updateCrewRecap");
  return (await updateCrewRecap({ enabled })).data.enabled;
};

export const changeUserAvatarUrl = async (params: {
  uid: string;
  avatarUrl: string | null;
}): Promise<PublicProfile> => {
  const { avatarUrl, uid } = params;
  try {
    const changeUserAvatarUrlFunction = httpsCallable<{ avatarUrl: string | null }, PublicProfile>(
      functions,
      "changeUserAvatarUrl",
    );
    const convertedUrl = avatarUrl ? ((await uploadImageAsync(avatarUrl, `user-avatars/${uid}`)) ?? null) : null;
    const response = await changeUserAvatarUrlFunction({ avatarUrl: convertedUrl });
    if (!response.data || response.data === undefined) throw Error("Failed to update user avatar url");
    return response.data;
  } catch (error: any) {
    console.error("Failed to update user avatar url: ", error);
    throw error;
  }
};

export const changeWeeklyTarget = async (params: {
  weeklyTarget: WeeklyTargetDays;
}): Promise<firestoreTimestamp | firestoreTimestampV2> => {
  const { weeklyTarget } = params;
  try {
    const changeWeeklyTargetFunction = httpsCallable<
      { weeklyTarget: WeeklyTargetDays },
      firestoreTimestamp | firestoreTimestampV2
    >(functions, "changeWeeklyTarget");

    const response = await changeWeeklyTargetFunction({ weeklyTarget });
    if (!response.data || response.data === undefined) throw Error("Failed to update weekly target");
    return response.data;
  } catch (error: any) {
    console.error("Failed to update weekly target");
    throw error;
  }
};

/**
 * Saves the user's body metrics (gender, height, weight, body fat) through the `updateMetrics` Cloud Function.
 * @returns The metrics saved on the server.
 */
export const updateMetrics = async (metrics: Metrics): Promise<Metrics> => {
  const updateMetricsFunction = httpsCallable<{ metrics: Metrics }, Metrics>(functions, "updateMetrics");
  const response = await updateMetricsFunction({ metrics });
  if (!response.data) throw Error("Failed to update metrics");
  return response.data;
};

/** Saves the user's birthday ("YYYY-MM-DD"), or removes it when null. Returns what the server saved. */
export const updateBirthday = async (birthday: string | null): Promise<string | null> => {
  const updateBirthdayFunction = httpsCallable<{ birthday: string | null }, { birthday: string | null }>(
    functions,
    "updateBirthday",
  );
  const response = await updateBirthdayFunction({ birthday });
  return response.data.birthday;
};

export const cancelDeloadWeek = async (): Promise<{ success: boolean; msg: string }> => {
  const cancelDeloadWeekFunction = httpsCallable<void, { success: boolean; msg: string }>(
    functions,
    "cancelDeloadWeek",
  );
  const response = await cancelDeloadWeekFunction();
  if (!response.data) throw Error("Failed to cancel deload week");
  return response.data;
};

export const startDeloadWeek = async (): Promise<{ success: boolean; msg: string }> => {
  try {
    const startDeloadWeekFunction = httpsCallable<void, { success: boolean; msg: string }>(
      functions,
      "startDeloadWeek",
    );

    const response = await startDeloadWeekFunction();
    if (!response.data || response.data === undefined) throw Error("Failed to start deload week");
    return response.data;
  } catch (error: any) {
    console.error("Failed to start deload week");
    throw error;
  }
};

export const fetchUsersHomeTimezone = async ({ params }: { params: { uid: string } }): Promise<string | null> => {
  try {
    const fetchUsersHomeTimezoneFunction = httpsCallable<{ uid: string }, string>(
      functions,
      "fetchUsersHomeTimezone",
    );
    const response = await fetchUsersHomeTimezoneFunction({ uid: params.uid });
    return response.data;
  } catch (error: any) {
    throw error;
  }
};

export const fetchUserLeaderboardEntry = async ({
  params,
}: {
  params: { uid: string };
}): Promise<LeaderboardEntry | null> => {
  const { uid } = params;
  try {
    const leaderboardEntriesDoc = doc(db, `leaderboardEntries/${uid}`);
    const snapshot = await getDoc(leaderboardEntriesDoc);
    if (!snapshot.exists()) {
      return null;
    }

    return snapshot.data() as LeaderboardEntry;
  } catch (error: any) {
    throw error;
  }
};

export const getPublicProfile = async (uid: string): Promise<PublicProfile | null> => {
  if (!uid) {
    return null;
  }

  const snapshot = await getDoc(doc(db, "publicProfiles", uid));

  if (!snapshot.exists()) {
    return null;
  }

  const data = snapshot.data() || {};

  return {
    uid: snapshot.id,
    displayName: typeof data.displayName === "string" ? data.displayName : "",
    username: typeof data.username === "string" ? data.username : "",
    avatarUrl: typeof data.avatarUrl === "string" ? data.avatarUrl : null,
    avatarVersion: typeof data.avatarVersion === "number" ? data.avatarVersion : 0,
    avatarUpdatedAt: data.avatarUpdatedAt,
  };
};

export const updateHomeTimezone = async (
  params: UpdateHomeTimezoneRequest,
): Promise<UpdateHomeTimezoneResponse> => {
  const update = httpsCallable<UpdateHomeTimezoneRequest, UpdateHomeTimezoneResponse>(
    functions,
    "updateHomeTimezone",
  );
  return (await update(params)).data;
};

type HomeTimezoneFields = Pick<
  User,
  | "homeTimezone"
  | "homeTimezoneUpdatedAt"
  | "pendingHomeTimezone"
  | "pendingHomeTimezoneWeekId"
  | "pendingHomeTimezoneStartsAt"
  | "currentWeekId"
>;

export const subscribeToHomeTimezone = (uid: string, onChange: (fields: HomeTimezoneFields) => void) =>
  onSnapshot(
    doc(db, `users/${uid}`),
    (snapshot) => {
      const data = snapshot.data();
      if (!data || typeof data.homeTimezone !== "string") return;
      onChange({
        homeTimezone: data.homeTimezone,
        homeTimezoneUpdatedAt: data.homeTimezoneUpdatedAt,
        pendingHomeTimezone: data.pendingHomeTimezone ?? null,
        pendingHomeTimezoneWeekId: data.pendingHomeTimezoneWeekId ?? null,
        pendingHomeTimezoneStartsAt: data.pendingHomeTimezoneStartsAt ?? null,
        currentWeekId: data.currentWeekId,
      });
    },
    (error) => console.error("Unable to sync home timezone:", error),
  );
