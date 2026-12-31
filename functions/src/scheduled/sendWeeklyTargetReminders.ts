import { Timestamp } from "firebase-admin/firestore";
import { logger } from "firebase-functions";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { getUserWeekAggregate } from "../firestore/user.js";
import { getDayMarker } from "../firestore/workout.js";
import { db } from "../lib/firebaseAdmin.js";
import { isAccountDeleting } from "../services/accountDeletionGuard.js";
import { sendPushNotificationToUser } from "../services/notificationService.js";
import { UserDoc } from "../types/user.js";
import { UserWeekAggregate } from "../types/workout.js";
import { forEachDoc } from "../utils/forEachDoc.js";
import { handleGetLocalDateKey } from "../utils/weekId.js";

const HOUR_MS = 60 * 60_000;
// Weeks reset Monday at 4 AM home time, so 42 hours earlier is Saturday at 10 AM.
const REMINDER_LEAD_HOURS = 42;
// Runs repeat within this window so a missed run can still catch up.
const REMINDER_WINDOW_HOURS = 1;
const WEEKDAYS = 5;
const WEEKEND_DAYS = 2;

/** Reminds users on Saturday morning, in their home timezone, when their weekly target is still within reach. */
export const sendWeeklyTargetReminders = onSchedule(
  // Every 15 minutes because some timezones are offset by 30 or 45 minutes.
  { schedule: "every 15 minutes", timeZone: "UTC", region: "us-central1", retryCount: 3, memory: "256MiB" },
  () => sendDueWeeklyTargetReminders(Timestamp.now()),
);

export async function sendDueWeeklyTargetReminders(now: Timestamp): Promise<void> {
  const latestReset = Timestamp.fromMillis(now.toMillis() + REMINDER_LEAD_HOURS * HOUR_MS);
  const earliestReset = Timestamp.fromMillis(latestReset.toMillis() - REMINDER_WINDOW_HOURS * HOUR_MS);

  const endingWeeks = db.collection("userWeekAggregates")
    .where("finalizedAt", "==", null)
    .where("weekEndAt", ">", earliestReset)
    .where("weekEndAt", "<=", latestReset)
    .orderBy("weekEndAt", "asc");

  const counts = { sent: 0, skipped: 0, failed: 0 };
  await forEachDoc(endingWeeks, async (doc) => {
    const uid = doc.get("uid");
    try {
      counts[await sendWeeklyTargetReminder(uid, doc.get("weekId"), now)]++;
    } catch (error) {
      // One user's failure must not stop everyone else's reminder.
      counts.failed++;
      logger.error("Weekly target reminder failed", { uid, error });
    }
  });
  logger.info("sendWeeklyTargetReminders finished", counts);
}

/** Sends at most one reminder per user for each week. */
export async function sendWeeklyTargetReminder(
  uid: string,
  weekId: string,
  now: Timestamp,
): Promise<"sent" | "skipped" | "failed"> {
  const userRef = db.doc(`users/${uid}`);
  // Mark the week before sending: a missed reminder is better than a repeated one.
  const reminder = await db.runTransaction(async (tx) => {
    if (await isAccountDeleting(uid, tx)) return null;
    const user = (await tx.get(userRef)).data() as UserDoc | undefined;
    if (!user?.homeTimezone || user.weeklyTargetReminderEnabled === false) return null;
    if (user.lastTargetReminderWeekId === weekId) return null;

    const week = (await getUserWeekAggregate(tx, uid, weekId)).data() as UserWeekAggregate | undefined;
    if (!week?.isOfficialWeek || week.isDeloadWeek) return null;
    const daysNeeded = getDaysNeededThisWeekend(week);
    if (!daysNeeded) return null;

    const today = handleGetLocalDateKey(now.toDate(), user.homeTimezone);
    if ((await getDayMarker(tx, uid, weekId, today)).exists) return null;

    tx.update(userRef, { lastTargetReminderWeekId: weekId });
    return { daysNeeded, weeklyTargetDays: week.weeklyTargetDays };
  });
  if (!reminder) return "skipped";

  const result = await sendPushNotificationToUser({
    recipientUid: uid,
    title: "Your weekly target",
    body: reminder.daysNeeded === 1
      ? `One more day hits your ${reminder.weeklyTargetDays}-day target. You have today and tomorrow.`
      : `Two more days hit your ${reminder.weeklyTargetDays}-day target. Today and tomorrow both count.`,
    type: "weekly_target_reminder",
    data: { weekId, screen: "home" },
    logId: `weekly_target_${weekId}`,
  });
  if (result.status === "failed") return "failed";
  return result.successCount > 0 ? "sent" : "skipped";
}

/** Days still needed to hit the target, or null when a reminder would not help. */
function getDaysNeededThisWeekend({ weeklyTargetDays, activeDaysThisWeek }: UserWeekAggregate): number | null {
  // Someone who trained every weekday is on track, even with a 6 or 7 day target.
  if (activeDaysThisWeek >= WEEKDAYS) return null;
  const daysNeeded = weeklyTargetDays - activeDaysThisWeek;
  return daysNeeded >= 1 && daysNeeded <= WEEKEND_DAYS ? daysNeeded : null;
}
