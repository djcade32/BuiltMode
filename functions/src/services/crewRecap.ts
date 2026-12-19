import {
  Crew,
  CrewMilestone,
  CrewMilestones,
  CrewRecapDoc,
  CrewRecapMemberWeek,
  CrewRecapSummary,
  CrewStreak,
  getCrewMilestoneTitle,
  isCrewWeekCounted,
  isFullCrewWeek,
} from "@builtmode/shared/types/crew";
import dayjs from "dayjs";
import timezone from "dayjs/plugin/timezone.js";
import utc from "dayjs/plugin/utc.js";
import { DocumentData, Timestamp, Transaction } from "firebase-admin/firestore";
import { db } from "../lib/firebaseAdmin.js";
import { subtractWeeks } from "../utils/time.js";
import { isAccountDeleting } from "./accountDeletionGuard.js";
import { getCrewMilestonePost, getNextCrewMilestones } from "./crewMilestones.js";

dayjs.extend(utc);
dayjs.extend(timezone);

const HOUR_MS = 60 * 60_000;
// Weeks close at different times around the world, up to 26 hours apart.
// If a member's week still hasn't closed after this, the recap is built without waiting.
export const RECAP_DEADLINE_HOURS = 30;
// Recap notifications arrive between 9 AM and 9 PM in each member's home timezone.
const SEND_START_HOUR = 9;
const SEND_END_HOUR = 21;

export const recapRef = (crewId: string, weekId: string) => db.doc(`crews/${crewId}/recaps/${weekId}`);
export const recapJobRef = (crewId: string, weekId: string) => db.doc(`crewRecapJobs/${crewId}_${weekId}`);
const deliveryRef = (crewId: string, weekId: string, uid: string) =>
  db.doc(`crewRecapDeliveries/${crewId}_${weekId}_${uid}`);

/** crewRecapJobs/{crewId}_{weekId}: a recap waiting on a member whose week hasn't closed. */
export type CrewRecapJob = { crewId: string; weekId: string; deadlineAt: Timestamp };

/** crewRecapDeliveries/{crewId}_{weekId}_{uid}: one recap notification, deleted once handled. */
export type CrewRecapDelivery = { crewId: string; weekId: string; uid: string; sendAfter: Timestamp };

export type BuildRecapResult = "built" | "already_built" | "waiting" | "crew_gone";

/** The first moment, at or after `now`, between 9 AM and 9 PM in the timezone. */
export function getRecapSendAfter(now: Date, homeTimezone: string): Date {
  const local = dayjs(now).tz(homeTimezone);
  if (local.hour() >= SEND_START_HOUR && local.hour() < SEND_END_HOUR) return now;
  const morningDate = local.hour() < SEND_START_HOUR ? local : local.add(1, "day");
  return dayjs.tz(`${morningDate.format("YYYY-MM-DD")}T09:00:00`, homeTimezone).toDate();
}

/** Same rule as the crew's "This week" card: practice and deload weeks aren't counted. */
export function summarizeRecap(members: CrewRecapMemberWeek[]): CrewRecapSummary {
  const counted = members.filter((member) => !member.isPracticeWeek && !member.isDeloadWeek);
  return {
    membersCounted: counted.length,
    membersMetTarget: counted.filter((member) => member.metTarget).length,
  };
}

/**
 * The crew streak after a finished week. Every counted member meeting their target
 * adds a week; a week with fewer than two counted members pauses it; anything else ends it.
 * Only a streak that reached the week before carries on.
 */
export function getNextCrewStreak(previous: CrewStreak | undefined, weekId: string, summary: CrewRecapSummary): CrewStreak {
  // A week can only be applied once, and never before a later one.
  if (previous && previous.lastWeekId >= weekId) return previous;
  const carried = previous?.lastWeekId === subtractWeeks(weekId, 1) ? previous.currentWeeks : 0;
  const bestWeeks = previous?.bestWeeks ?? 0;
  if (!isCrewWeekCounted(summary)) return { currentWeeks: carried, bestWeeks, lastWeekId: weekId };
  const currentWeeks = isFullCrewWeek(summary) ? carried + 1 : 0;
  return { currentWeeks, bestWeeks: Math.max(bestWeeks, currentWeeks), lastWeekId: weekId };
}

/** What a crew has built up over its finished weeks. */
type CrewHistory = { streak?: CrewStreak; milestones?: CrewMilestones };

function addRecapToHistory(history: CrewHistory, recap: CrewRecapDoc): Required<CrewHistory> {
  const summary = summarizeRecap(recap.members);
  const streak = getNextCrewStreak(history.streak, recap.weekId, summary);
  const milestones = getNextCrewMilestones(history.milestones, {
    weekId: recap.weekId,
    summary,
    previousStreakWeeks: history.streak?.currentWeeks ?? 0,
    streakWeeks: streak.currentWeeks,
    earnedAtMs: recap.builtAt.toMillis(),
  });
  return { streak, milestones };
}

/**
 * The crew's streak and milestones. Crews from before milestones existed have none saved,
 * so theirs are worked out from their past recaps until the next recap saves them.
 */
export async function getCrewHistory(crew: Crew, tx?: Transaction): Promise<CrewHistory> {
  if (crew.milestones) return { streak: crew.streak, milestones: crew.milestones };
  const query = db.collection(`crews/${crew.crewId}/recaps`).orderBy("weekId");
  const recaps = await (tx ? tx.get(query) : query.get());
  return recaps.docs.map((doc) => doc.data() as CrewRecapDoc).reduce<CrewHistory>(addRecapToHistory, {});
}

/** The week after `weekId` starts, at midnight UTC. Used when a member has no record for the week. */
function fallbackWeekEnd(weekId: string): Timestamp {
  return Timestamp.fromDate(dayjs.utc(weekId).add(7, "day").toDate());
}

function toMemberWeek(uid: string, aggregate: DocumentData | undefined): CrewRecapMemberWeek {
  // No record means the member never started an official week, so they're getting started.
  if (!aggregate) {
    return { uid, weeklyTargetDays: 0, activeDays: 0, metTarget: false, isDeloadWeek: false, isPracticeWeek: true, streakWeeks: 0 };
  }
  return {
    uid,
    weeklyTargetDays: aggregate.weeklyTargetDays ?? 0,
    activeDays: aggregate.activeDaysThisWeek ?? 0,
    metTarget: aggregate.metTargetThisWeek ?? false,
    isDeloadWeek: aggregate.isDeloadWeek ?? false,
    isPracticeWeek: !aggregate.isOfficialWeek,
    streakWeeks: aggregate.streakWeeks ?? 0,
  };
}

/**
 * Writes the crew's recap for `weekId` once every member's week has closed.
 * While someone's week is still open it records a deadline instead; with `force`
 * (the deadline has passed) it builds with whatever the open weeks show now.
 */
export async function buildCrewRecap(
  crewId: string,
  weekId: string,
  now: Timestamp,
  { force = false } = {},
): Promise<BuildRecapResult> {
  return db.runTransaction(async (tx) => {
    const jobRef = recapJobRef(crewId, weekId);
    const [recapSnap, crewSnap, jobSnap] = await Promise.all([
      tx.get(recapRef(crewId, weekId)), tx.get(db.doc(`crews/${crewId}`)), tx.get(jobRef),
    ]);
    if (recapSnap.exists) {
      if (jobSnap.exists) tx.delete(jobRef);
      return "already_built";
    }
    const crew = crewSnap.data() as Crew | undefined;
    if (!crew) {
      if (jobSnap.exists) tx.delete(jobRef);
      return "crew_gone";
    }

    const aggregates = await Promise.all(crew.memberUids.map(async (uid) =>
      (await tx.get(db.doc(`userWeekAggregates/${uid}_${weekId}`))).data()));
    const someoneStillOpen = aggregates.some((aggregate) => aggregate && !aggregate.finalizedAt);
    if (someoneStillOpen && !force) {
      if (!jobSnap.exists) {
        const job: CrewRecapJob = {
          crewId, weekId, deadlineAt: Timestamp.fromMillis(now.toMillis() + RECAP_DEADLINE_HOURS * HOUR_MS),
        };
        tx.set(jobRef, job);
      }
      return "waiting";
    }

    // Only people who were in the crew before their week ended belong in its recap.
    const members = crew.memberUids
      .map((uid, index) => ({ uid, aggregate: aggregates[index] }))
      .filter(({ uid, aggregate }) => {
        const weekEnd: Timestamp = aggregate?.weekEndAt ?? fallbackWeekEnd(weekId);
        return crew.members[uid].joinedAt.toMillis() < weekEnd.toMillis();
      })
      .map(({ uid, aggregate }) => toMemberWeek(uid, aggregate));

    const recipients = await getRecipients(tx, members, now);
    const history = await getCrewHistory(crew, tx);

    const recap: CrewRecapDoc = { crewId, weekId, members, builtAt: now };
    tx.set(recapRef(crewId, weekId), recap);
    const nextHistory = addRecapToHistory(history, recap);
    tx.update(db.doc(`crews/${crewId}`), nextHistory);
    // Only this week's milestones are posted, not older ones found while catching up.
    for (const milestone of nextHistory.milestones.earned.filter((earned) => earned.weekId === weekId)) {
      const post = getCrewMilestonePost(crew, milestone);
      tx.set(db.doc(`feedItems/${post.feedItemId}`), post);
    }
    if (jobSnap.exists) tx.delete(jobRef);
    for (const { uid, sendAfter } of recipients) {
      const delivery: CrewRecapDelivery = { crewId, weekId, uid, sendAfter };
      tx.set(deliveryRef(crewId, weekId, uid), delivery);
    }
    return "built";
  });
}

/** Who gets a notification. A one-person crew, or a week where nobody was counted, notifies no one. */
async function getRecipients(tx: Transaction, members: CrewRecapMemberWeek[], now: Timestamp) {
  if (members.length < 2 || summarizeRecap(members).membersCounted === 0) return [];
  const recipients: { uid: string; sendAfter: Timestamp }[] = [];
  for (const member of members) {
    if (await isAccountDeleting(member.uid, tx)) continue;
    const homeTimezone = (await tx.get(db.doc(`users/${member.uid}`))).get("homeTimezone");
    if (typeof homeTimezone !== "string") continue;
    recipients.push({ uid: member.uid, sendAfter: Timestamp.fromDate(getRecapSendAfter(now.toDate(), homeTimezone)) });
  }
  return recipients;
}

/** The notification text, e.g. "Last week, 4 of 6 members met their target. Milestone earned: 50 Targets Met." */
export function getRecapNotificationBody(summary: CrewRecapSummary, earned: CrewMilestone[] = []): string {
  const result = getRecapResult(summary);
  if (earned.length === 0) return result;
  const label = earned.length === 1 ? "Milestone earned" : "Milestones earned";
  return `${result} ${label}: ${earned.map(getCrewMilestoneTitle).join(", ")}.`;
}

function getRecapResult(summary: CrewRecapSummary): string {
  const { membersCounted, membersMetTarget } = summary;
  if (membersCounted > 1 && membersMetTarget === membersCounted) {
    return `Last week, all ${membersCounted} members met their target.`;
  }
  const noun = membersCounted === 1 ? "member" : "members";
  return `Last week, ${membersMetTarget} of ${membersCounted} ${noun} met their target.`;
}
