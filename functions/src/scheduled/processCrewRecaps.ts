import type { Crew, CrewRecapDoc } from "@builtmode/shared/types/crew";
import { Query, QueryDocumentSnapshot, Timestamp } from "firebase-admin/firestore";
import { logger } from "firebase-functions";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { db } from "../lib/firebaseAdmin.js";
import { isAccountDeleting } from "../services/accountDeletionGuard.js";
import {
  buildCrewRecap,
  CrewRecapDelivery,
  CrewRecapJob,
  getRecapNotificationBody,
  recapRef,
  summarizeRecap,
} from "../services/crewRecap.js";
import { sendPushNotificationToUser } from "../services/notificationService.js";
import { UserDoc } from "../types/user.js";

const PAGE_SIZE = 100;

/** Builds recaps that waited too long, then sends recap notifications that are due. */
export const processCrewRecaps = onSchedule(
  // Every 15 minutes because some timezones are offset by 30 or 45 minutes.
  { schedule: "every 15 minutes", timeZone: "UTC", region: "us-central1", retryCount: 3, memory: "256MiB" },
  () => processDueCrewRecaps(Timestamp.now()),
);

export async function processDueCrewRecaps(now: Timestamp): Promise<void> {
  const counts = { built: 0, sent: 0, skipped: 0, failed: 0 };

  const overdueJobs = db.collection("crewRecapJobs").where("deadlineAt", "<=", now).orderBy("deadlineAt", "asc");
  await forEachDoc(overdueJobs, async (doc) => {
    const { crewId, weekId } = doc.data() as CrewRecapJob;
    try {
      if (await buildCrewRecap(crewId, weekId, now, { force: true }) === "built") counts.built++;
    } catch (error) {
      counts.failed++;
      logger.error("Overdue crew recap build failed", { crewId, weekId, error });
    }
  });

  const dueDeliveries = db.collection("crewRecapDeliveries").where("sendAfter", "<=", now).orderBy("sendAfter", "asc");
  await forEachDoc(dueDeliveries, async (doc) => {
    try {
      counts[await sendCrewRecapNotification(doc.ref.path)]++;
    } catch (error) {
      // One member's failure must not stop everyone else's notification.
      counts.failed++;
      logger.error("Crew recap notification failed", { path: doc.ref.path, error });
    }
  });

  logger.info("processCrewRecaps finished", counts);
}

/** Sends one recap notification. The delivery is deleted first: a missed notification is better than a repeated one. */
export async function sendCrewRecapNotification(deliveryPath: string): Promise<"sent" | "skipped" | "failed"> {
  const claim = await db.runTransaction(async (tx) => {
    const deliverySnap = await tx.get(db.doc(deliveryPath));
    const delivery = deliverySnap.data() as CrewRecapDelivery | undefined;
    if (!delivery) return null;
    const { crewId, weekId, uid } = delivery;
    const [crewSnap, recapSnap, userSnap] = await Promise.all([
      tx.get(db.doc(`crews/${crewId}`)), tx.get(recapRef(crewId, weekId)), tx.get(db.doc(`users/${uid}`)),
    ]);
    const deleting = await isAccountDeleting(uid, tx);
    tx.delete(deliverySnap.ref);

    const crew = crewSnap.data() as Crew | undefined;
    const recap = recapSnap.data() as CrewRecapDoc | undefined;
    const user = userSnap.data() as UserDoc | undefined;
    if (deleting || !crew || !recap || !user || user.crewRecapEnabled === false) return null;
    // Someone who left the crew since the week ended doesn't hear about it.
    if (!crew.memberUids.includes(uid)) return null;
    // Count only people still in the crew, matching what the crew screen shows.
    const currentMembers = recap.members.filter((member) => crew.memberUids.includes(member.uid));
    const earned = crew.milestones?.earned.filter((milestone) => milestone.weekId === weekId);
    return { crewId, weekId, uid, crewName: crew.name, summary: summarizeRecap(currentMembers), earned };
  });
  if (!claim || claim.summary.membersCounted === 0) return "skipped";

  const result = await sendPushNotificationToUser({
    recipientUid: claim.uid,
    title: claim.crewName,
    body: getRecapNotificationBody(claim.summary, claim.earned),
    type: "crew_weekly_recap",
    data: { crewId: claim.crewId, weekId: claim.weekId },
    logId: `crew_recap_${claim.crewId}_${claim.weekId}`,
  });
  if (result.status === "failed") return "failed";
  return result.successCount > 0 ? "sent" : "skipped";
}

async function forEachDoc(query: Query, handle: (doc: QueryDocumentSnapshot) => Promise<void>): Promise<void> {
  let lastDoc: QueryDocumentSnapshot | undefined;
  while (true) {
    const page = query.limit(PAGE_SIZE);
    const snapshot = await (lastDoc ? page.startAfter(lastDoc) : page).get();
    for (const doc of snapshot.docs) await handle(doc);
    if (snapshot.size < PAGE_SIZE) return;
    lastDoc = snapshot.docs[snapshot.docs.length - 1];
  }
}
