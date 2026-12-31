import { FieldValue, Timestamp, getFirestore } from "firebase-admin/firestore";
import { getMessaging } from "firebase-admin/messaging";
import { isAccountDeleting } from "./accountDeletionGuard.js";

const db = getFirestore();

type NotificationType =
  | "friend_request"
  | "accepted_friend_request"
  | "official_week_started"
  | "milestone_achieved"
  | "weekly_plan_reminder"
  | "weekly_target_reminder"
  | "year_recap"
  | "crew_invite"
  | "crew_invite_accepted"
  | "crew_removed"
  | "crew_deleted"
  | "crew_ownership_transferred"
  | "crew_weekly_recap"
  | "crew_nudge"
  | "crew_workout"
  | "crew_pledge";

type SendPushNotificationInput = {
  recipientUid: string;
  title: string;
  body: string;
  type: NotificationType;
  data?: Record<string, string>;
  excludeTokens?: string[];
  logId?: string;
};

type PushTokenDoc = {
  uid: string;
  token: string;
  platform?: "ios" | "android";
  enabled?: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
};

const MAX_TOKENS_PER_MULTICAST = 500;
// Matches the app's unseen listener, so the icon shows the same number before and after the app opens.
const MAX_BADGE_COUNT = 99;

export type PushDeliveryResult = {
  status: "sent" | "partial" | "failed" | "skipped_no_tokens" | "account_deleted";
  completedTokens: string[];
  retryable: boolean;
  successCount: number;
  failureCount: number;
};

export async function sendPushNotificationToUser({
  recipientUid, title, body, type, data = {}, excludeTokens = [], logId,
}: SendPushNotificationInput): Promise<PushDeliveryResult> {
  const result: PushDeliveryResult = {
    status: "skipped_no_tokens", completedTokens: [], retryable: false, successCount: 0, failureCount: 0,
  };
  if (await isAccountDeleting(recipientUid)) return { ...result, status: "account_deleted" };
  const snapshot = await db.collection(`users/${recipientUid}/pushTokens`).where("enabled", "==", true).get();
  const excluded = new Set(excludeTokens);
  const tokens = [...new Set(snapshot.docs.map((doc) => (doc.data() as PushTokenDoc).token))]
    .filter((token) => token && !excluded.has(token));
  const badge = tokens.length ? await countUnseenForBadge(recipientUid, logId) : undefined;
  for (const tokenChunk of chunkArray(tokens, MAX_TOKENS_PER_MULTICAST)) {
    try {
      const response = await getMessaging().sendEachForMulticast({
        tokens: tokenChunk, notification: { title, body }, data: { ...data, type, recipientUid },
        apns: { payload: { aps: { sound: "default", badge } } },
        android: { priority: "high", notification: { sound: "default", notificationCount: badge } },
      });
      const invalidTokens: string[] = [];
      response.responses.forEach((delivery, index) => {
        const token = tokenChunk[index];
        if (delivery.success) {
          result.completedTokens.push(token);
          result.successCount++;
        } else {
          result.failureCount++;
          const code = delivery.error?.code;
          if (code === "messaging/registration-token-not-registered" || code === "messaging/invalid-registration-token") {
            invalidTokens.push(token);
            result.completedTokens.push(token);
          } else result.retryable = true;
          console.warn("Push delivery failed", { code });
        }
      });
      // Token cleanup must not cause successfully delivered notifications to be retried.
      if (invalidTokens.length) {
        try { await disableInvalidTokens(recipientUid, invalidTokens); }
        catch (error) { console.warn("Push token cleanup failed", error); }
      }
    } catch (error) {
      result.failureCount += tokenChunk.length;
      result.retryable = true;
      console.warn("Push request failed", error);
    }
  }
  result.status = !tokens.length ? "skipped_no_tokens"
    : result.failureCount ? (result.successCount ? "partial" : "failed") : "sent";
  // Logging is independent of delivery; a log failure must not duplicate a successful push.
  try {
    await createNotificationLog({ recipientUid, title, body, type, data, logId,
      status: result.status, successCount: result.successCount, failureCount: result.failureCount });
  } catch (error) { console.warn("Notification log failed", error); }
  return result;
}

/**
 * The app icon badge number: unseen inbox notifications plus the one being sent.
 * The inbox entry is written after the push, so it is added here unless a retry already wrote it.
 * Returns undefined when counting fails, so the push still goes out without a number.
 */
async function countUnseenForBadge(uid: string, logId?: string): Promise<number | undefined> {
  try {
    const [unseen, existing] = await Promise.all([
      db.collection(`users/${uid}/notifications`).where("readAt", "==", null).count().get(),
      logId ? db.doc(`users/${uid}/notifications/${logId}`).get() : null,
    ]);
    const newEntry = existing?.exists ? 0 : 1;
    return Math.min(unseen.data().count + newEntry, MAX_BADGE_COUNT);
  } catch (error) {
    console.warn("Badge count failed", error);
    return undefined;
  }
}

async function disableInvalidTokens(uid: string, invalidTokens: string[]): Promise<void> {
  const tokenSnapshot = await db
    .collection(`users/${uid}/pushTokens`)
    .where("token", "in", invalidTokens.slice(0, 30))
    .get();

  const batch = db.batch();

  tokenSnapshot.docs.forEach((doc) => {
    batch.update(doc.ref, {
      enabled: false,
      disabledAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
  });

  await batch.commit();
}

/** Adds a message to the user's notification inbox without sending a push notification. */
export async function sendInboxNotification(input: {
  recipientUid: string;
  title: string;
  body: string;
  type: NotificationType;
  data?: Record<string, string>;
}): Promise<void> {
  try {
    await createNotificationLog({ ...input, data: input.data ?? {}, status: "inbox_only" });
  } catch (error) { console.warn("Notification log failed", error); }
}

async function createNotificationLog(input: {
  recipientUid: string;
  title: string;
  body: string;
  type: NotificationType;
  data: Record<string, string>;
  status: "sent" | "partial" | "failed" | "skipped_no_tokens" | "inbox_only";
  logId?: string;
  successCount?: number;
  failureCount?: number;
}): Promise<void> {
  await db.runTransaction(async (tx) => {
    const relatedUids = [input.recipientUid, input.data.fromUid, input.data.targetUid, input.data.actorUid];
    for (const uid of relatedUids) {
      if (uid && await isAccountDeleting(uid, tx)) return;
    }
    const ref = input.logId
      ? db.doc(`users/${input.recipientUid}/notifications/${input.logId}`)
      : db.collection(`users/${input.recipientUid}/notifications`).doc();
    const existing = input.logId ? await tx.get(ref) : null;
    tx.set(ref, {
      title: input.title,
      body: input.body,
      type: input.type,
      data: input.data,
      status: input.status,
      successCount: input.successCount ?? 0,
      failureCount: input.failureCount ?? 0,
      readAt: existing?.get("readAt") ?? null,
      createdAt: existing?.get("createdAt") ?? FieldValue.serverTimestamp(),
    });
  });
}

function chunkArray<T>(items: T[], chunkSize: number): T[][] {
  const chunks: T[][] = [];

  for (let i = 0; i < items.length; i += chunkSize) {
    chunks.push(items.slice(i, i + chunkSize));
  }

  return chunks;
}
