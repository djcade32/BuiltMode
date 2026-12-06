import { randomUUID } from "node:crypto";
import { onDocumentCreated } from "firebase-functions/v2/firestore";
import { milestoneSchema } from "@builtmode/shared/schemas/milestone";
import { db } from "../lib/firebaseAdmin.js";
import { isAccountDeleting } from "../services/accountDeletionGuard.js";
import { sendPushNotificationToUser } from "../services/notificationService.js";

const LEASE_MS = 5 * 60_000;

export async function deliverMilestoneNotification(uid: string, milestoneId: string) {
  const eventRef = db.doc(`users/${uid}/milestones/${milestoneId}`);
  const deliveryRef = db.doc(`users/${uid}/milestoneNotificationDelivery/${milestoneId}`);
  const attemptId = randomUUID();
  const claim = await db.runTransaction(async (tx) => {
    if (await isAccountDeleting(uid, tx)) return null;
    const user = await tx.get(db.doc(`users/${uid}`));
    const event = await tx.get(eventRef);
    const delivery = await tx.get(deliveryRef);
    const parsed = milestoneSchema.safeParse(event.data());
    if (!user.exists || !parsed.success || parsed.data.id !== milestoneId) return null;
    const milestone = parsed.data;
    if (milestone.earnedVia !== "week_finalization" || milestone.type === "activity_days_milestone" ||
      milestone.expiresAt <= Date.now() || delivery.get("status") === "complete") return null;
    // Throw so a duplicate invocation cannot acknowledge an unfinished delivery.
    if ((delivery.get("leaseUntil") ?? 0) > Date.now()) throw new Error("Milestone notification delivery is in progress.");
    const completedTokens = (delivery.get("completedTokens") ?? []) as string[];
    tx.set(deliveryRef, { attemptId, status: "sending", leaseUntil: Date.now() + LEASE_MS, completedTokens });
    return { milestone, completedTokens };
  });
  if (!claim) return;
  let retryable = true;
  let completedTokens = claim.completedTokens;
  try {
    const { milestone } = claim;
    const title = milestone.type === "week_streak_milestone"
      ? `${milestone.threshold} weeks of discipline.` : `Mode Score ${milestone.threshold} reached`;
    const body = milestone.type === "week_streak_milestone"
      ? `You met your training target for ${milestone.threshold} qualifying weeks. View your milestone.`
      : "You reached a new level of consistency. View your lifetime achievement.";
    const result = await sendPushNotificationToUser({
      recipientUid: uid, title, body, type: "milestone_achieved",
      data: { milestoneId, screen: "milestoneHistory" },
      excludeTokens: completedTokens, logId: `milestone_${milestoneId}`,
    });
    completedTokens = [...new Set([...completedTokens, ...result.completedTokens])];
    retryable = result.retryable;
  } finally {
    await db.runTransaction(async (tx) => {
      if (await isAccountDeleting(uid, tx)) return;
      const user = await tx.get(db.doc(`users/${uid}`));
      const delivery = await tx.get(deliveryRef);
      if (!user.exists || delivery.get("attemptId") !== attemptId) return;
      tx.update(deliveryRef, { status: retryable ? "retry" : "complete", leaseUntil: 0, completedTokens });
    });
  }
  if (retryable) throw new Error("Milestone push has retryable delivery failures.");
}

export const notifyMilestoneAchieved = onDocumentCreated({
  document: "users/{uid}/milestones/{milestoneId}", region: "us-central1", retry: true, timeoutSeconds: 60,
}, (event) => deliverMilestoneNotification(event.params.uid, event.params.milestoneId));
