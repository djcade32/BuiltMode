import { createHash } from "node:crypto";
import { MILESTONE_NOTICE_MS, STREAK_MILESTONES, milestoneRequestSchema, milestoneSchema } from "@builtmode/shared/schemas/milestone";
import { FeedItem } from "@builtmode/shared/schemas/social";
import { Timestamp, Transaction } from "firebase-admin/firestore";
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
  return () => {
    tx.set(stateRef, next);
    if (!week.isDeloadWeek && week.isOfficialWeek && threshold && eventRef && !existing?.exists && expiresAt > now.toMillis()) {
      tx.create(eventRef, { id, type: "week_streak_milestone", threshold, streakId: next.streakId,
        weekId: week.weekId, achievedAt, expiresAt, dismissedAt: null, sharedAt: null, feedItemId: null });
    }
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
    if (milestone.sharedAt) return { success: true, feedItemId: milestone.feedItemId };
    if (milestone.dismissedAt || milestone.expiresAt <= now.toMillis()) {
      throw new HttpsError("failed-precondition", "This milestone announcement has expired or been dismissed.");
    }
    const profile = user.data()!;
    const feedItemId = `milestone_${hash(`${uid}:${milestone.id}`)}`;
    const post: FeedItem = {
      feedItemId, actorUid: uid, actorUsername: profile.username, actorDisplayName: profile.displayName,
      actorAvatarUrl: profile.avatarUrl ?? null, type: "week_streak_milestone", visibility: "friends",
      milestone: { id: milestone.id, threshold: milestone.threshold, achievedAt: milestone.achievedAt },
      workoutType: null, workoutName: null, durationSeconds: null, exerciseCount: null, totalSets: null,
      isPracticeWeek: false, completedAt: Timestamp.fromMillis(milestone.achievedAt), weekId: milestone.weekId,
      localDateKey: null, modeScore: null, weeklyTargetDays: null, weeklyProgress: null,
      currentWeekStreak: milestone.threshold, caption: null, photoUrl: null, respectCount: 0,
      createdAt: now, updatedAt: now,
    };
    tx.create(db.doc(`feedItems/${feedItemId}`), post);
    tx.create(db.doc(`userFeeds/${uid}/items/${feedItemId}`), post);
    tx.update(ref, { sharedAt: now.toMillis(), feedItemId });
    return { success: true, feedItemId };
  });
}

export const shareMilestone = onCall((request) => handleMilestoneAction(request.auth?.uid, request.data, "share"));
export const dismissMilestone = onCall((request) => handleMilestoneAction(request.auth?.uid, request.data, "dismiss"));
