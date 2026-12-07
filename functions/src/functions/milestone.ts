import { createHash } from "node:crypto";
import { MODE_SCORE_MILESTONES, ACTIVITY_DAY_MILESTONES, MILESTONE_NOTICE_MS, STREAK_MILESTONES, Milestone, milestoneRequestSchema, milestoneSchema, milestoneSharingPreferenceSchema, updateMilestoneSharingRequestSchema } from "@builtmode/shared/schemas/milestone";
import { FeedItem } from "@builtmode/shared/schemas/social";
import { DocumentData, Timestamp, Transaction } from "firebase-admin/firestore";
import { HttpsError, onCall } from "firebase-functions/v2/https";
import { db } from "../lib/firebaseAdmin.js";
import { assertAccountActive } from "../services/accountDeletionGuard.js";
import { UserWeekAggregate } from "../types/workout.js";

type StreakState = { count: number; streakId: string | null; lastWeekEnd: number };
const hash = (value: string) => createHash("sha256").update(value).digest("hex");

function advance(state: StreakState, week: UserWeekAggregate): StreakState {
  const end = week.weekEndAt.toMillis();
  // Missing training weeks must not silently extend a streak. Allow DST shifts.
  const start = week.weekStartAt?.toMillis() ?? end - 7 * 86400000;
  const continuous = !state.lastWeekEnd || start - state.lastWeekEnd < 86400000;
  const previous = continuous ? state : { count: 0, streakId: null, lastWeekEnd: 0 };
  if (!week.isOfficialWeek || week.isDeloadWeek) return { ...previous, lastWeekEnd: end };
  const met = week.metTargetThisWeek || week.activeDaysThisWeek >= week.weeklyTargetDays;
  return {
    count: met ? previous.count + 1 : 0,
    streakId: met ? previous.streakId ?? week.weekId : null,
    lastWeekEnd: end,
  };
}

/** Read before any transaction writes; apply the returned writes with week finalization. */
export async function prepareMilestoneFinalization(tx: Transaction, week: UserWeekAggregate, now: Timestamp) {
  const stateRef = db.doc(`users/${week.uid}/milestoneState/streak`);
  const stateSnap = await tx.get(stateRef);
  let state = stateSnap.data() as StreakState | undefined;
  if (!state) {
    // One-time baseline: preserve existing progress, without issuing old achievements.
    const history = await tx.get(db.collection("userWeekAggregates").where("uid", "==", week.uid));
    const previous = history.docs.map((doc) => doc.data() as UserWeekAggregate)
      .filter((item) => item.weekEndAt && item.weekEndAt.toMillis() < week.weekEndAt.toMillis())
      .sort((a, b) => a.weekEndAt.toMillis() - b.weekEndAt.toMillis());
    if (previous.some((item) => item.finalizedAt === null)) {
      throw new HttpsError("failed-precondition", "Earlier weeks must be finalized first.");
    }
    state = previous.reduce(advance, { count: 0, streakId: null, lastWeekEnd: 0 });
  }
  if (state.lastWeekEnd >= week.weekEndAt.toMillis()) return () => {};
  const next = advance(state, week);
  const achievedAt = week.weekEndAt.toMillis();
  const expiresAt = achievedAt + MILESTONE_NOTICE_MS;
  const threshold = STREAK_MILESTONES.find((value) => value === next.count);
  const id = threshold && next.streakId ? `streak_${hash(next.streakId)}_${threshold}` : null;
  const eventRef = id ? db.doc(`users/${week.uid}/milestones/${id}`) : null;
  const existing = eventRef ? await tx.get(eventRef) : null;
  const shouldCreate = !week.isDeloadWeek && week.isOfficialWeek && threshold && eventRef && !existing?.exists;
  // Read the preference in the same transaction as earning/publishing. A concurrent
  // toggle forces a retry, and its server timestamp prevents sharing older weeks.
  const preferenceSnap = shouldCreate
    ? await tx.get(db.doc(`users/${week.uid}/milestoneSettings/sharing`))
    : null;
  const preference = milestoneSharingPreferenceSchema.safeParse(preferenceSnap?.data());
  const automaticallyShare = expiresAt > now.toMillis() && preference.success && preference.data.enabled &&
    preference.data.enabledAt !== null && preference.data.enabledAt <= achievedAt;
  const profile = automaticallyShare ? await tx.get(db.doc(`users/${week.uid}`)) : null;
  return () => {
    tx.set(stateRef, next);
    if (shouldCreate && eventRef && id && threshold && next.streakId) {
      const milestone: Milestone = {
        id, type: "week_streak_milestone", threshold, streakId: next.streakId, earnedVia: "week_finalization",
        weekId: week.weekId, achievedAt, expiresAt, dismissedAt: null,
        sharedAt: null, sharedVia: null, feedItemId: null,
      };
      const publication = profile?.exists
        ? publishMilestone(tx, week.uid, profile.data()!, milestone, "automatic", now)
        : {};
      tx.create(eventRef, { ...milestone, ...publication });
    }
  };
}

/** Prepare before workout writes so counting, earning and publishing commit together. */
export async function prepareActivityDayMilestone(
  tx: Transaction, uid: string, sessionId: string, weekId: string,
  monthId: string, localDateKey: string, now: Timestamp,
) {
  // A retry of an already-saved workout cannot earn another activity day.
  if ((await tx.get(db.doc(`workouts/${sessionId}`))).exists) return () => {};
  const stateRef = db.doc(`users/${uid}/milestoneState/activityDays`);
  const state = await tx.get(stateRef);
  let count: number;
  let alreadyActive: boolean;
  if (!state.exists) {
    // Monthly date maps preserve the dates recorded at completion, across timezone changes.
    // Use dates rather than summed workout/day totals to deduplicate historical activity.
    const history = await tx.get(db.collection("userMonthAggregates").where("uid", "==", uid));
    const dates = new Set<string>();
    for (const month of history.docs) {
      for (const [date, workouts] of Object.entries(month.get("workoutCountByDate") ?? {})) {
        if (typeof workouts === "number" && workouts > 0) dates.add(date);
      }
    }
    count = dates.size;
    alreadyActive = dates.has(localDateKey);
  } else {
    count = state.get("count");
    const month = await tx.get(db.doc(`userMonthAggregates/${uid}_${monthId}`));
    alreadyActive = (month.get("workoutCountByDate")?.[localDateKey] ?? 0) > 0;
  }
  const next = count + (alreadyActive ? 0 : 1);
  const threshold = !alreadyActive ? ACTIVITY_DAY_MILESTONES.find((value) => value === next) : undefined;
  const id = threshold ? `activity_days_${threshold}` : null;
  const eventRef = id ? db.doc(`users/${uid}/milestones/${id}`) : null;
  const existing = eventRef ? await tx.get(eventRef) : null;
  const shouldCreate = eventRef && threshold && !existing?.exists;
  const preferenceSnap = shouldCreate ? await tx.get(db.doc(`users/${uid}/milestoneSettings/sharing`)) : null;
  const preference = milestoneSharingPreferenceSchema.safeParse(preferenceSnap?.data());
  const automaticallyShare = preference.success && preference.data.enabled &&
    preference.data.enabledAt !== null && preference.data.enabledAt <= now.toMillis();
  const profile = automaticallyShare ? await tx.get(db.doc(`users/${uid}`)) : null;
  return () => {
    tx.set(stateRef, { count: next });
    if (shouldCreate && eventRef && id && threshold) {
      const milestone: Milestone = {
        id, type: "activity_days_milestone", threshold, weekId, workoutSessionId: sessionId, earnedVia: "workout",
        achievedAt: now.toMillis(), expiresAt: now.toMillis() + MILESTONE_NOTICE_MS,
        dismissedAt: null, sharedAt: null, sharedVia: null, feedItemId: null,
      };
      const publication = profile?.exists
        ? publishMilestone(tx, uid, profile.data()!, milestone, "automatic", now) : {};
      tx.create(eventRef, { ...milestone, ...publication });
    }
  };
}

/** Call only for official, non-deload scoring, before any transaction writes. */
export async function prepareModeScoreMilestone(tx: Transaction, input: {
  uid: string; weekId: string; score: number; previousScore: number;
  scoreVersion: number; achievedAt: number; now: Timestamp; sessionId?: string;
  earnedVia?: "workout" | "week_finalization";
}) {
  const { uid, weekId, score, previousScore, scoreVersion, achievedAt, now, sessionId } = input;
  if (sessionId && (await tx.get(db.doc(`workouts/${sessionId}`))).exists) return () => {};
  const stateRef = db.doc(`users/${uid}/milestoneState/modeScore`);
  const state = await tx.get(stateRef);
  let highestScore = state.exists ? state.get("highestScore") as number : previousScore;
  if (!state.exists) {
    // Retained scores establish past progress without announcing a historical backlog.
    const history = await tx.get(db.collection("userWeekAggregates").where("uid", "==", uid));
    for (const week of history.docs) {
      const value = week.get("modeScore");
      if (week.get("isOfficialWeek") && !week.get("isDeloadWeek") && typeof value === "number") {
        highestScore = Math.max(highestScore, value);
      }
    }
  }
  const crossed = MODE_SCORE_MILESTONES.filter((threshold) => threshold > highestScore && threshold <= score);
  const refs = crossed.map((threshold) => db.doc(`users/${uid}/milestones/mode_score_${threshold}`));
  const existing = refs.length ? await tx.getAll(...refs) : [];
  const highestCrossed = crossed[crossed.length - 1];
  const expiresAt = achievedAt + MILESTONE_NOTICE_MS;
  const preferenceSnap = crossed.length ? await tx.get(db.doc(`users/${uid}/milestoneSettings/sharing`)) : null;
  const preference = milestoneSharingPreferenceSchema.safeParse(preferenceSnap?.data());
  const automaticallyShare = expiresAt > now.toMillis() && preference.success && preference.data.enabled &&
    preference.data.enabledAt !== null && preference.data.enabledAt <= achievedAt;
  const profile = automaticallyShare ? await tx.get(db.doc(`users/${uid}`)) : null;
  return () => {
    tx.set(stateRef, { highestScore: Math.max(highestScore, score) });
    crossed.forEach((threshold, index) => {
      if (existing[index].exists) return;
      const announce = threshold === highestCrossed;
      const milestone: Milestone = {
        id: refs[index].id, type: "mode_score_milestone", threshold, score, scoreVersion, weekId,
        earnedVia: input.earnedVia ?? "workout",
        ...(sessionId && input.earnedVia !== "week_finalization" ? { workoutSessionId: sessionId } : {}),
        achievedAt,
        // Lower thresholds remain recorded, but never enter the announcement/share window.
        expiresAt: announce ? expiresAt : achievedAt,
        dismissedAt: null, sharedAt: null, sharedVia: null, feedItemId: null,
      };
      const publication = announce && profile?.exists
        ? publishMilestone(tx, uid, profile.data()!, milestone, "automatic", now) : {};
      tx.create(refs[index], { ...milestone, ...publication });
    });
  };
}

export async function handleMilestoneAction(uid: string | undefined, input: unknown, action: "share" | "dismiss") {
  if (!uid) throw new HttpsError("unauthenticated", "Sign in to continue.");
  const parsed = milestoneRequestSchema.safeParse(input);
  if (!parsed.success) throw new HttpsError("invalid-argument", "Invalid milestone.");
  return db.runTransaction(async (tx) => {
    await assertAccountActive(uid, tx);
    const user = await tx.get(db.doc(`users/${uid}`));
    if (!user.exists) throw new HttpsError("not-found", "Account not found.");
    const ref = db.doc(`users/${uid}/milestones/${parsed.data.id}`);
    const snapshot = await tx.get(ref);
    if (!snapshot.exists) throw new HttpsError("not-found", "Milestone not found.");
    const milestone = milestoneSchema.parse(snapshot.data());
    const now = Timestamp.now();
    if (action === "dismiss") {
      if (!milestone.dismissedAt) tx.update(ref, { dismissedAt: now.toMillis() });
      return { success: true, feedItemId: milestone.feedItemId };
    }
    // A repeated request after a lost response returns the original publication.
    if (milestone.sharedAt) return { success: true, feedItemId: milestone.feedItemId, sharedVia: milestone.sharedVia ?? "manual" };
    // Dismissal and expiration only hide the Home announcement. The owner can
    // still share their permanent achievement from History, once per milestone.
    const publication = publishMilestone(tx, uid, user.data()!, milestone, "manual", now);
    tx.update(ref, publication);
    return { success: true, ...publication };
  });
}

export const shareMilestone = onCall((request) => handleMilestoneAction(request.auth?.uid, request.data, "share"));
export const dismissMilestone = onCall((request) => handleMilestoneAction(request.auth?.uid, request.data, "dismiss"));

/** All reads happen before calling this shared publication writer. */
function publishMilestone(
  tx: Transaction, uid: string, profile: DocumentData, milestone: Milestone,
  sharedVia: "manual" | "automatic", now: Timestamp,
) {
  const feedItemId = `milestone_${hash(`${uid}:${milestone.id}`)}`;
  const post: FeedItem = {
    feedItemId, actorUid: uid, actorUsername: profile.username, actorDisplayName: profile.displayName,
    actorAvatarUrl: profile.avatarUrl ?? null, type: milestone.type, visibility: "friends",
    milestone: { id: milestone.id, threshold: milestone.threshold, achievedAt: milestone.achievedAt },
    workoutType: null, workoutName: null, durationSeconds: null, exerciseCount: null, totalSets: null,
    isPracticeWeek: false, completedAt: Timestamp.fromMillis(milestone.achievedAt), weekId: milestone.weekId,
    localDateKey: null, modeScore: null, weeklyTargetDays: null, weeklyProgress: null,
    currentWeekStreak: milestone.type === "week_streak_milestone" ? milestone.threshold : null, caption: null, photoUrl: null, respectCount: 0,
    createdAt: now, updatedAt: now,
  };
  tx.create(db.doc(`feedItems/${feedItemId}`), post);
  tx.create(db.doc(`userFeeds/${uid}/items/${feedItemId}`), post);
  return { sharedAt: now.toMillis(), feedItemId, sharedVia };
}

export async function handleUpdateMilestoneSharing(uid: string | undefined, input: unknown) {
  if (!uid) throw new HttpsError("unauthenticated", "Sign in to continue.");
  const parsed = updateMilestoneSharingRequestSchema.safeParse(input);
  if (!parsed.success) throw new HttpsError("invalid-argument", "Invalid sharing preference.");
  return db.runTransaction(async (tx) => {
    await assertAccountActive(uid, tx);
    const user = await tx.get(db.doc(`users/${uid}`));
    if (!user.exists) throw new HttpsError("not-found", "Account not found.");
    const ref = db.doc(`users/${uid}/milestoneSettings/sharing`);
    const previous = milestoneSharingPreferenceSchema.safeParse((await tx.get(ref)).data());
    const enabled = parsed.data.enabled;
    // Repeated enable requests preserve the original opt-in boundary.
    const enabledAt = enabled
      ? previous.success && previous.data.enabled && previous.data.enabledAt !== null
        ? previous.data.enabledAt
        : Date.now()
      : null;
    const preference = { enabled, enabledAt };
    tx.set(ref, preference);
    return preference;
  });
}

export const updateMilestoneSharing = onCall((request) =>
  handleUpdateMilestoneSharing(request.auth?.uid, request.data));
