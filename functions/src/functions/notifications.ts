import {
  clearNotificationsRequestSchema,
  markNotificationsSeenRequestSchema,
} from "@builtmode/shared/schemas/notification";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { HttpsError, onCall } from "firebase-functions/v2/https";
import { db } from "../lib/firebaseAdmin.js";
import { assertAccountActive } from "../services/accountDeletionGuard.js";

// Firestore allows at most 500 writes in one batch.
const BATCH_SIZE = 400;

function requireUid(uid: string | undefined): string {
  if (!uid) throw new HttpsError("unauthenticated", "User must be signed in.");
  return uid;
}

/** Marks every unseen notification up to and including `throughMs` as seen. */
export async function handleMarkNotificationsSeen(authUid: string | undefined, data: unknown) {
  const uid = requireUid(authUid);
  const parsed = markNotificationsSeenRequestSchema.safeParse(data);
  if (!parsed.success) throw new HttpsError("invalid-argument", "Invalid notifications request.");
  await assertAccountActive(uid);

  // Filtering by date here, instead of in the query, avoids needing a composite index.
  const unseen = await db.collection(`users/${uid}/notifications`).where("readAt", "==", null).get();
  const seen = unseen.docs.filter((doc) => doc.get("createdAt").toMillis() <= parsed.data.throughMs);

  for (let start = 0; start < seen.length; start += BATCH_SIZE) {
    const batch = db.batch();
    seen.slice(start, start + BATCH_SIZE)
      .forEach((doc) => batch.update(doc.ref, { readAt: FieldValue.serverTimestamp() }));
    await batch.commit();
  }
  return { success: true };
}

/** Permanently deletes one notification, or every notification up to and including `throughMs`. */
export async function handleClearNotifications(authUid: string | undefined, data: unknown) {
  const uid = requireUid(authUid);
  const parsed = clearNotificationsRequestSchema.safeParse(data);
  if (!parsed.success) throw new HttpsError("invalid-argument", "Invalid notifications request.");
  await assertAccountActive(uid);

  if ("notificationId" in parsed.data) {
    await db.doc(`users/${uid}/notifications/${parsed.data.notificationId}`).delete();
    return { success: true };
  }

  // Stored times are more precise than a millisecond, so compare against the next one.
  const cutoff = Timestamp.fromMillis(parsed.data.throughMs + 1);
  const page = db.collection(`users/${uid}/notifications`).where("createdAt", "<", cutoff).limit(BATCH_SIZE);
  let snapshot;
  do {
    snapshot = await page.get();
    const batch = db.batch();
    snapshot.docs.forEach((doc) => batch.delete(doc.ref));
    await batch.commit();
  } while (snapshot.size === BATCH_SIZE);
  return { success: true };
}

export const markNotificationsSeen = onCall((request) => handleMarkNotificationsSeen(request.auth?.uid, request.data));
export const clearNotifications = onCall((request) => handleClearNotifications(request.auth?.uid, request.data));
