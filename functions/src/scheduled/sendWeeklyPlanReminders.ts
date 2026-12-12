import { Query, QueryDocumentSnapshot, Timestamp } from "firebase-admin/firestore";
import { logger } from "firebase-functions";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { db } from "../lib/firebaseAdmin.js";
import { isAccountDeleting } from "../services/accountDeletionGuard.js";
import { sendPushNotificationToUser } from "../services/notificationService.js";
import { UserDoc } from "../types/user.js";
import { handleGetWeekWindow } from "../utils/weekId.js";

const PAGE_SIZE = 100;
const HOUR_MS = 60 * 60_000;
// Weeks reset Monday at 4 AM home time, so 10 hours earlier is Sunday at 6 PM.
const REMINDER_LEAD_HOURS = 10;
// Runs repeat within this window so a missed run can still catch up.
const REMINDER_WINDOW_HOURS = 1;

/** Reminds users on Sunday evening, in their home timezone, to plan the week ahead. */
export const sendWeeklyPlanReminders = onSchedule(
  // Every 15 minutes because some timezones are offset by 30 or 45 minutes.
  { schedule: "every 15 minutes", timeZone: "UTC", region: "us-central1", retryCount: 3, memory: "256MiB" },
  () => sendDueWeeklyPlanReminders(Timestamp.now()),
);

export async function sendDueWeeklyPlanReminders(now: Timestamp): Promise<void> {
  const latestReset = Timestamp.fromMillis(now.toMillis() + REMINDER_LEAD_HOURS * HOUR_MS);
  const earliestReset = Timestamp.fromMillis(latestReset.toMillis() - REMINDER_WINDOW_HOURS * HOUR_MS);

  const endingWeeks = db.collection("userWeekAggregates")
    .where("finalizedAt", "==", null)
    .where("weekEndAt", ">", earliestReset)
    .where("weekEndAt", "<=", latestReset)
    .orderBy("weekEndAt", "asc");
  // Users in their practice week may not have a week aggregate yet.
  const firstOfficialWeeks = db.collection("users")
    .where("officialWeekStatus", "==", "practice")
    .where("officialStartAt", ">", earliestReset)
    .where("officialStartAt", "<=", latestReset)
    .orderBy("officialStartAt", "asc");

  const counts = { sent: 0, skipped: 0, failed: 0 };
  const remind = async (uid: string, resetAt: Timestamp) => {
    try {
      counts[await sendWeeklyPlanReminder(uid, resetAt)]++;
    } catch (error) {
      // One user's failure must not stop everyone else's reminder.
      counts.failed++;
      logger.error("Weekly plan reminder failed", { uid, error });
    }
  };

  await forEachDoc(endingWeeks, (doc) => remind(doc.get("uid"), doc.get("weekEndAt")));
  await forEachDoc(firstOfficialWeeks, (doc) => remind(doc.id, doc.get("officialStartAt")));
  logger.info("sendWeeklyPlanReminders finished", counts);
}

/** Sends at most one reminder per user for the week starting at `resetAt`. */
export async function sendWeeklyPlanReminder(uid: string, resetAt: Timestamp): Promise<"sent" | "skipped" | "failed"> {
  const userRef = db.doc(`users/${uid}`);
  // Mark the week before sending: a missed reminder is better than a repeated one.
  const weekId = await db.runTransaction(async (tx) => {
    if (await isAccountDeleting(uid, tx)) return null;
    const user = (await tx.get(userRef)).data() as UserDoc | undefined;
    if (!user?.homeTimezone || user.weeklyPlanReminderEnabled === false) return null;
    const nextWeekId = handleGetWeekWindow(resetAt.toDate(), user.homeTimezone).weekId;
    if (user.lastPlanReminderWeekId === nextWeekId) return null;
    tx.update(userRef, { lastPlanReminderWeekId: nextWeekId });
    return nextWeekId;
  });
  if (!weekId) return "skipped";

  const result = await sendPushNotificationToUser({
    recipientUid: uid,
    title: "Plan your week",
    body: "Your new week starts Monday at 4 AM. Check your weekly target and home timezone tonight.",
    type: "weekly_plan_reminder",
    data: { weekId, screen: "settings" },
    logId: `weekly_plan_${weekId}`,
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
