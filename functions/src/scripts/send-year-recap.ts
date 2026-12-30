/**
 * Tells everyone whose 2026 recap is ready, once each. It only previews unless SEND=true.
 *
 * Preview, sends nothing:  GCLOUD_PROJECT=<project-id> npm run send:year-recap
 * Send to one account:     GCLOUD_PROJECT=<project-id> ONLY_UID=<uid> SEND=true npm run send:year-recap
 * Send to everyone:        GCLOUD_PROJECT=<project-id> SEND=true npm run send:year-recap
 *
 * Safe to rerun: nobody is notified twice. Run it again later the same day to reach people
 * whose local time was outside the sending hours, and anyone whose push failed.
 */
import { FieldPath, FieldValue } from "firebase-admin/firestore";
import { handleGetYearRecap } from "../functions/yearRecap.js";
import { db } from "../lib/firebaseAdmin.js";
import { sendPushNotificationToUser } from "../services/notificationService.js";
import { UserDoc } from "../types/user.js";

const YEAR = 2026;
const PAGE_SIZE = 100;
// Sends from 9 AM until 8 PM in each user's home timezone.
const FIRST_HOUR = 9;
const LAST_HOUR = 20;

type Outcome = "would_send" | "sent" | "inbox_only" | "already_sent" | "outside_hours" | "no_recap" | "failed";
type Options = { send: boolean; now?: Date };

/** Notifies one user if their recap is ready. Without `send`, it only reports what would happen. */
export async function notifyYearRecap(uid: string, { send, now = new Date() }: Options): Promise<Outcome> {
  const userRef = db.doc(`users/${uid}`);
  const user = (await userRef.get()).data() as UserDoc | undefined;
  if (!user?.homeTimezone) return "no_recap";
  if (user.yearRecapNotifiedYear === YEAR) return "already_sent";
  if (!isSendingHour(now, user.homeTimezone)) return "outside_hours";

  const response = await handleGetYearRecap(uid, { year: YEAR }, now);
  if (response.status !== "ready") return "no_recap";
  const days = response.recap.activeDateKeys.length;
  const title = `Your ${YEAR} is ready`;
  const body = `${days} ${days === 1 ? "day" : "days"} built. See what you did with your year.`;
  console.log(`${send ? "Sending to" : "Would send to"} ${uid}: ${title}. ${body}`);
  if (!send) return "would_send";

  // Mark the user before sending: a missed notification is better than a repeated one.
  const isFirst = await db.runTransaction(async (tx) => {
    if ((await tx.get(userRef)).get("yearRecapNotifiedYear") === YEAR) return false;
    tx.update(userRef, { yearRecapNotifiedYear: YEAR });
    return true;
  });
  if (!isFirst) return "already_sent";

  const result = await sendPushNotificationToUser({
    recipientUid: uid,
    title,
    body,
    type: "year_recap",
    // App versions without the recap don't know this type, so they open Home.
    data: { screen: "home" },
    logId: `year_recap_${YEAR}`,
  });
  if (result.status === "failed") {
    // No device received it, so let the next run try again.
    await userRef.update({ yearRecapNotifiedYear: FieldValue.delete() });
    return "failed";
  }
  return result.successCount > 0 ? "sent" : "inbox_only";
}

function isSendingHour(now: Date, timeZone: string): boolean {
  const hour = Number(new Intl.DateTimeFormat("en-US", { hour: "numeric", hourCycle: "h23", timeZone }).format(now));
  return hour >= FIRST_HOUR && hour < LAST_HOUR;
}

async function main() {
  // The Admin SDK reads the project when this file loads, so it must be set on the command line.
  if (!process.env.GCLOUD_PROJECT) throw new Error("GCLOUD_PROJECT must be provided.");
  const send = process.env.SEND === "true";
  const onlyUid = process.env.ONLY_UID;
  const totals: Partial<Record<Outcome, number>> = {};

  const notify = async (uid: string) => {
    let outcome: Outcome = "failed";
    try {
      outcome = await notifyYearRecap(uid, { send });
    } catch (error) {
      // One user's failure must not stop everyone else's notification.
      console.error("Year recap notification failed", { uid, error });
    }
    totals[outcome] = (totals[outcome] ?? 0) + 1;
  };

  if (onlyUid !== undefined) {
    // An empty ONLY_UID is a mistake, and must not turn into a send to everyone.
    if (!onlyUid) throw new Error("ONLY_UID is empty.");
    await notify(onlyUid);
  } else {
    let lastUid = "";
    while (true) {
      const users = db.collection("users").orderBy(FieldPath.documentId()).limit(PAGE_SIZE);
      const page = await (lastUid ? users.startAfter(lastUid) : users).select().get();
      for (const user of page.docs) await notify(user.id);
      if (page.size < PAGE_SIZE) break;
      lastUid = page.docs[page.size - 1].id;
    }
  }
  console.log(send ? "Finished sending" : "Preview only, nothing was sent", totals);
}

// Tests import this file without running it.
if (process.argv[1]?.endsWith("send-year-recap.ts")) {
  main()
    .then(() => process.exit(0))
    .catch((error: unknown) => {
      console.error("Year recap notifications failed", error);
      process.exit(1);
    });
}
