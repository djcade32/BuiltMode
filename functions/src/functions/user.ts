import {
  CreateUserProfileRequest,
  CreateUserProfileResponse,
  updateBirthdayRequestSchema,
  updateCrewRecapRequestSchema,
  updateWeeklyPlanReminderRequestSchema,
  updateWeeklyTargetReminderRequestSchema,
} from "@builtmode/shared/schemas/user";
import { firestoreTimestamp, firestoreTimestampV2 } from "@builtmode/shared/types/firestore";
import { Metrics, PublicProfile, User, UserStats } from "@builtmode/shared/types/user";
import dayjs from "dayjs";
import timezone from "dayjs/plugin/timezone.js";
import utc from "dayjs/plugin/utc.js";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/https";
import { createInitialEntry } from "../firestore/leaderboard.js";
import {
  changeUserAvatarUrl,
  changeWeeklyTarget,
  createPublicProfile,
  createUser,
  createUsernameIndex,
  createUserStats,
  getPublicProfile,
  getUserByUid,
  getUsernameIndex,
  updateUserBirthday,
  updateUserMetrics,
} from "../firestore/user.js";
import { db } from "../lib/firebaseAdmin.js";
import { assertAccountActive } from "../services/accountDeletionGuard.js";
import { getHomeTimezoneChangeSchedule } from "../utils/homeTimezoneChange.js";
import { LeaderboardEntry } from "../types/leaderboard.js";
import { UserDoc, WeeklyTargetDays } from "../types/user.js";
import { handleGetNextOfficialStartWeekId, handleGetWeekId, handleGetWeekWindow } from "../utils/weekId.js";

dayjs.extend(utc);
dayjs.extend(timezone);

/** 
  Create new user profile.

  Add User to `user/{uid}` and `leaderboardEntries/{uid}` in Firestore
  @param {string} uid User's uid
  @param {CreateUserProfileRequest} user User object to save in Firestore
  @return On success return User else return null
*/
export async function handleCreateUserProfile(
  uid: string,
  user: CreateUserProfileRequest,
): Promise<CreateUserProfileResponse> {
  const { homeTimezone, username, displayName, avatarUrl, weeklyTargetDays, goal, metrics, birthday, invitedByUid } = user;

  const usernameLower = username.trim().toLowerCase();
  const now = Timestamp.now();

  const currentWeekId = handleGetWeekId(now.toDate(), homeTimezone);
  const officialStartWeekId = handleGetNextOfficialStartWeekId(now.toDate(), homeTimezone);

  const isPracticeWeek = currentWeekId < officialStartWeekId;

  /**
   * This should represent the exact UTC timestamp for:
   * officialStartWeekId at Monday 4:00 AM in the user's homeTimezone.
   */
  const officialStartAt = handleGetOfficialStartAt(officialStartWeekId, homeTimezone);

  const officialWeekStatus: UserDoc["officialWeekStatus"] = isPracticeWeek ? "practice" : "official";

  const officialStartedAt = isPracticeWeek ? null : now;

  await db.runTransaction(async (tx) => {
    const existingUser = await getUserByUid(tx, uid);
    if (existingUser.exists) {
      throw new HttpsError("already-exists", "Profile already exists.");
    }

    const usernameTaken = await getUsernameIndex(tx, usernameLower);
    if (usernameTaken.exists) {
      throw new HttpsError("already-exists", "Username is already taken.");
    }

    // Only keep a referral from a real user. A bad invite should never block signup.
    const inviterExists =
      invitedByUid !== undefined && invitedByUid !== uid && (await getUserByUid(tx, invitedByUid)).exists;

    const userDoc: UserDoc = {
      uid,
      username: username.trim(),
      usernameLower,
      displayName: displayName.trim(),
      goal,
      // Firestore rejects undefined fields, so leave it out when skipped.
      ...(birthday && { birthday }),
      ...(inviterExists && { invitedByUid }),
      metrics: metrics ?? null,
      avatarUrl: avatarUrl ?? "",
      homeTimezone,

      weeklyTargetDays,
      currentWeekId,
      officialStartWeekId,
      officialStartAt,
      officialWeekStatus,
      lastEnsuredWeekId: null,

      /**
       * If the user signs up exactly inside their official week,
       * they are official immediately.
       *
       * If they are still in practice week, this stays null until the cron job
       * promotes them.
       */
      officialStartedAt,

      createdAt: now,
      updatedAt: now,
      homeTimezoneSetAt: now,
    };

    const leaderboardEntry: LeaderboardEntry = {
      uid,
      weekId: currentWeekId,
      isRanked: false,
      modeScore: 0,
      streakWeeks: 0,
      displayName: displayName.trim(),
      usernameLower,
      updatedAt: now,
    };

    const userStatsDoc: UserStats = {
      currentWeekStreak: 0,
      bestWeekStreak: 0,
      modeScore: null,
      last30DayWeeklyAdherenceRate: {
        adherenceRate: 0,
        completedDays: 0,
        targetDays: 0,
        weeks: [],
        weeksIncluded: 0,
      },
      activity30DayRate: 0,
      totalTargetsMet: 0,
      totalWorkoutsLogged: 0,
      weeklyTargetDays,
      updatedAt: now,
    };

    const publicProfileDoc: PublicProfile = {
      uid,
      username,
      displayName,
      avatarUrl: avatarUrl ?? "",
      avatarVersion: 0,
      avatarUpdatedAt: now,
    };

    tx.create(db.doc(`users/${uid}/milestoneSettings/sharing`), {
      enabled: user.automaticallyShareMilestones === true,
      enabledAt: user.automaticallyShareMilestones === true ? now.toMillis() : null,
    });
    createUser(tx, userDoc);
    createUsernameIndex(tx, usernameLower, uid, now);
    createInitialEntry(tx, leaderboardEntry);
    createUserStats(tx, uid, userStatsDoc);
    createPublicProfile(tx, uid, publicProfileDoc);
  });

  return {
    uid,
    username: username.trim(),
    displayName: displayName.trim(),
    avatarUrl: avatarUrl ?? "",
    goal,
    metrics: metrics ?? undefined,
    homeTimezone,
    currentWeekId,
    officialStartWeekId,
    officialStartAt,
    officialWeekStatus,
    weeklyTargetDays,
    isPracticeWeek,
  };
}

export async function handleFetchingUserHomeTimezone(userId: string): Promise<string | null> {
  return await db.runTransaction(async (tx) => {
    const user = await getUserByUid(tx, userId);
    if (!user.exists) return null;
    const homeTimezone = user.data()?.homeTimezone;
    return typeof homeTimezone === "string" ? homeTimezone : null;
  });
}

/**
  Replace the user's body metrics (gender, height, weight, body fat).
  @param {string} uid User's uid
  @param {Metrics} metrics Validated metrics to save
  @return The saved metrics
*/
export async function handleUpdateMetrics(uid: string, metrics: Metrics): Promise<Metrics> {
  await db.runTransaction(async (tx) => {
    const user = await getUserByUid(tx, uid);
    if (!user.exists) {
      throw new HttpsError("not-found", "User profile not found.");
    }
    updateUserMetrics(tx, uid, metrics);
  });
  return metrics;
}

/** Saves the user's birthday, or removes it when birthday is null. */
export async function handleUpdateBirthday(
  uid: string | undefined,
  input: unknown,
): Promise<{ birthday: string | null }> {
  if (!uid) throw new HttpsError("unauthenticated", "User must be signed in.");
  const parsed = updateBirthdayRequestSchema.safeParse(input);
  if (!parsed.success) throw new HttpsError("invalid-argument", "Invalid birthday.");
  const { birthday } = parsed.data;

  await db.runTransaction(async (tx) => {
    const user = await getUserByUid(tx, uid);
    if (!user.exists) throw new HttpsError("not-found", "User profile not found.");
    updateUserBirthday(tx, uid, birthday);
  });
  return { birthday };
}

/** Turns the Sunday plan-your-week reminder on or off for every device on the account. */
export async function handleUpdateWeeklyPlanReminder(
  uid: string | undefined,
  input: unknown,
): Promise<{ enabled: boolean }> {
  if (!uid) throw new HttpsError("unauthenticated", "User must be signed in.");
  const parsed = updateWeeklyPlanReminderRequestSchema.safeParse(input);
  if (!parsed.success) throw new HttpsError("invalid-argument", "Invalid weekly plan reminder payload.");
  const { enabled } = parsed.data;

  await db.runTransaction(async (tx) => {
    await assertAccountActive(uid, tx);
    const userRef = db.doc(`users/${uid}`);
    if (!(await tx.get(userRef)).exists) throw new HttpsError("not-found", "User profile not found.");
    tx.update(userRef, { weeklyPlanReminderEnabled: enabled, updatedAt: FieldValue.serverTimestamp() });
  });
  return { enabled };
}

/** Turns the Saturday weekly target reminder on or off for every device on the account. */
export async function handleUpdateWeeklyTargetReminder(
  uid: string | undefined,
  input: unknown,
): Promise<{ enabled: boolean }> {
  if (!uid) throw new HttpsError("unauthenticated", "User must be signed in.");
  const parsed = updateWeeklyTargetReminderRequestSchema.safeParse(input);
  if (!parsed.success) throw new HttpsError("invalid-argument", "Invalid weekly target reminder payload.");
  const { enabled } = parsed.data;

  await db.runTransaction(async (tx) => {
    await assertAccountActive(uid, tx);
    const userRef = db.doc(`users/${uid}`);
    if (!(await tx.get(userRef)).exists) throw new HttpsError("not-found", "User profile not found.");
    tx.update(userRef, { weeklyTargetReminderEnabled: enabled, updatedAt: FieldValue.serverTimestamp() });
  });
  return { enabled };
}

export async function handleUpdateCrewRecap(
  uid: string | undefined,
  input: unknown,
): Promise<{ enabled: boolean }> {
  if (!uid) throw new HttpsError("unauthenticated", "User must be signed in.");
  const parsed = updateCrewRecapRequestSchema.safeParse(input);
  if (!parsed.success) throw new HttpsError("invalid-argument", "Invalid crew recap payload.");
  const { enabled } = parsed.data;

  await db.runTransaction(async (tx) => {
    await assertAccountActive(uid, tx);
    const userRef = db.doc(`users/${uid}`);
    if (!(await tx.get(userRef)).exists) throw new HttpsError("not-found", "User profile not found.");
    tx.update(userRef, { crewRecapEnabled: enabled, updatedAt: FieldValue.serverTimestamp() });
  });
  return { enabled };
}

export async function handleChangingUserAvatarUrl(
  uid: string,
  avatarUrl: string | null,
): Promise<PublicProfile | undefined> {
  const result = await db.runTransaction(async (tx) => {
    await getUserByUid(tx, uid);
    const fetchedProfile = (await getPublicProfile(tx, uid)).data();
    if (!fetchedProfile) {
      throw new HttpsError("not-found", "Public profile not found.");
    }
    const avatarVersion = (fetchedProfile.avatarVersion ?? 0) + 1;

    const updatedProfile: PublicProfile = {
      uid,
      avatarUrl,
      avatarVersion,
      username: fetchedProfile.username,
      displayName: fetchedProfile.displayName,
    };

    changeUserAvatarUrl(tx, uid, updatedProfile);
    return updatedProfile;
  });
  return result;
}

export async function handleChangingWeeklyTarget(
  uid: string,
  weeklyTarget: WeeklyTargetDays,
): Promise<firestoreTimestampV2 | firestoreTimestamp | undefined | null> {
  const result = await db.runTransaction(async (tx) => {
    const fetchedUser = (await getUserByUid(tx, uid)).data();
    if (!fetchedUser || fetchedUser === undefined) return undefined;
    const { homeTimezone } = fetchedUser;
    const nextWeekId = handleGetNextOfficialStartWeekId(Timestamp.now().toDate(), homeTimezone);

    const updatedUserDoc: User = {
      ...(fetchedUser as User),
      pendingWeeklyTargetDays: weeklyTarget,
      pendingWeeklyTargetStartsAt: handleGetOfficialStartAt(nextWeekId, homeTimezone),
    };

    await changeWeeklyTarget(tx, uid, updatedUserDoc);
    return updatedUserDoc.pendingWeeklyTargetStartsAt;
  });
  return result;
}

export function handleGetOfficialStartAt(
  officialStartWeekId: string,
  homeTimezone: string,
): Timestamp | firestoreTimestampV2 {
  if (!officialStartWeekId.trim()) {
    throw new Error("officialStartWeekId is required.");
  }

  if (!homeTimezone.trim()) {
    throw new Error("homeTimezone is required.");
  }

  const isValidWeekId = /^\d{4}-\d{2}-\d{2}$/.test(officialStartWeekId);

  if (!isValidWeekId) {
    throw new Error(`Invalid officialStartWeekId: ${officialStartWeekId}. Expected YYYY-MM-DD.`);
  }

  /**
   * officialStartWeekId represents the local Monday date.
   * BuiltMode official weeks begin Monday at 4:00 AM
   * in the user's home timezone.
   *
   * Example:
   * officialStartWeekId = "2026-06-08"
   * homeTimezone = "America/New_York"
   *
   * Local:
   * 2026-06-08 04:00:00 America/New_York
   *
   * Stored:
   * Firestore Timestamp in UTC
   */
  const officialStartLocal = dayjs.tz(`${officialStartWeekId} 04:00:00`, "YYYY-MM-DD HH:mm:ss", homeTimezone);

  if (!officialStartLocal.isValid()) {
    throw new Error(`Unable to calculate officialStartAt for ${officialStartWeekId} in ${homeTimezone}.`);
  }

  return Timestamp.fromDate(officialStartLocal.toDate());
}

export async function handleCancelDeloadWeek(uid: string): Promise<{ success: boolean; msg: string }> {
  const userRef = db.collection("users").doc(uid);

  return db.runTransaction(async (tx) => {
    const userSnap = await tx.get(userRef);
    if (!userSnap.exists) throw new HttpsError("not-found", "User not found.");

    const user = userSnap.data() as UserDoc;
    const pendingStart = user.pendingDeloadWeekStartsAt;
    if (!pendingStart) {
      return { success: false, msg: "There is no pending deload week to cancel." };
    }
    // Check inside the transaction so retries cannot cancel an activated deload.
    if (pendingStart.toMillis() <= Timestamp.now().toMillis()) {
      return { success: false, msg: "Your deload week has already started and cannot be canceled." };
    }

    tx.update(userRef, {
      pendingDeloadWeekStartsAt: null,
      updatedAt: FieldValue.serverTimestamp(),
    });
    return { success: true, msg: "Your scheduled deload week has been canceled." };
  });
}

export async function handleStartDeloadWeek(uid: string) {
  const result = await db.runTransaction(async (tx) => {
    const fetchedUser = (await getUserByUid(tx, uid)).data();
    if (!fetchedUser || fetchedUser === undefined) return undefined;

    let pendingDeloadWeekStartsAt = fetchedUser?.pendingDeloadWeekStartsAt;
    const lastDeloadWeekStartedAt = fetchedUser?.lastDeloadWeekStartedAt ?? null;
    console.log("lastDeloadWeekStartedAt: ", lastDeloadWeekStartedAt);

    // There is a deload already pending
    if (pendingDeloadWeekStartsAt && pendingDeloadWeekStartsAt !== null)
      return { success: false, msg: "There is a deload week already pending for next Monday." };

    const now = new Date();
    if (lastDeloadWeekStartedAt) {
      // Calculate 8 weeks from last deload week
      const nextEligibleDeloadWeek = dayjs(lastDeloadWeekStartedAt.toDate()).add(8, "weeks").toDate();
      console.log("nextEligibleDeloadWeek calculated is: ", nextEligibleDeloadWeek);
      const eligibleToDeload = dayjs(now).isAfter(nextEligibleDeloadWeek);
      if (!eligibleToDeload) return { success: false, msg: "You are not within the deload window." };
    }

    pendingDeloadWeekStartsAt = handleGetWeekWindow(now, fetchedUser.homeTimezone).weekEndAt;
    console.log("pendingDeloadWeekStartsAt: ", pendingDeloadWeekStartsAt);
    const updatedUserDoc: User = {
      ...(fetchedUser as User),
      pendingDeloadWeekStartsAt,
      lastDeloadWeekStartedAt,
      // A newly scheduled deload finishes before an existing timezone change.
      ...(fetchedUser.pendingHomeTimezone ? getHomeTimezoneChangeSchedule(
        { ...fetchedUser, pendingDeloadWeekStartsAt } as UserDoc,
        fetchedUser.pendingHomeTimezone,
        now,
      ) : {}),
    };
    const userRef = db.collection("users").doc(uid);
    tx.set(userRef, { ...updatedUserDoc, updatedAt: FieldValue.serverTimestamp() });
    return { success: true, msg: "Your deload week will start next Monday at 4:00 AM" };
  });
  return result;
}
