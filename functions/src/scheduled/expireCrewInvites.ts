import { Timestamp } from "firebase-admin/firestore";
import { logger } from "firebase-functions";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { db } from "../lib/firebaseAdmin.js";

const PAGE_SIZE = 200;

/**
 * Marks crew invitations older than 14 days as expired. Until this runs, the app
 * hides them and the server refuses to accept them, so a late run is harmless.
 */
export const expireCrewInvites = onSchedule(
  { schedule: "every day 03:00", timeZone: "UTC", region: "us-central1", retryCount: 3, memory: "256MiB" },
  async () => { await expireDueCrewInvites(Timestamp.now()); },
);

export async function expireDueCrewInvites(now: Timestamp): Promise<number> {
  let expired = 0;
  while (true) {
    const page = await db.collection("crewInvites")
      .where("status", "==", "pending")
      .where("expiresAt", "<=", now)
      .limit(PAGE_SIZE)
      .get();
    if (page.empty) break;

    const batch = db.batch();
    page.docs.forEach((doc) => batch.update(doc.ref, { status: "expired", updatedAt: now }));
    await batch.commit();
    expired += page.size;
    if (page.size < PAGE_SIZE) break;
  }
  if (expired > 0) logger.info("Expired crew invitations", { expired });
  return expired;
}
