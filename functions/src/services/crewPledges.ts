import { getExerciseId, getPledgeAmount, getPledgeSentence } from "@builtmode/shared";
import type { Crew, CrewPledge, CrewPledgeDoc, PledgeTerms, WorkoutPledge } from "@builtmode/shared/types/crew";
import type { FeedItem } from "@builtmode/shared/types/social";
import type { Exercise } from "@builtmode/shared/types/workout";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { db } from "../lib/firebaseAdmin.js";
import type { Workout } from "../types/workout.js";
import { addWeeks } from "../utils/time.js";
import { handleGetWeekId } from "../utils/weekId.js";

const FINISHED_SHOWN_MS = 30 * 24 * 60 * 60 * 1000;

const pledges = db.collection("crewPledges");
export const pledgeRef = (pledgeId: string) => pledges.doc(pledgeId);
export const getActivePledges = (uid: string) => pledges.where("uid", "==", uid).where("finishedAt", "==", null);
const pledgePostId = (pledgeId: string) => `crew_pledge_${pledgeId}`;

const getLastWeekId = (pledge: CrewPledgeDoc) => addWeeks(pledge.startWeekId, pledge.weeks - 1);
const isPledgeWeek = (pledge: CrewPledgeDoc, weekId: string) =>
  weekId >= pledge.startWeekId && weekId <= getLastWeekId(pledge);

/** Whether a workout with these exercises counts toward the pledge. */
export function isPledgeMet({ exercises, minimum }: Pick<PledgeTerms, "exercises" | "minimum">, done: Exercise[]): boolean {
  const matching = done.filter((exercise) =>
    exercises.some(({ exerciseId }) => exerciseId === getExerciseId(exercise)));
  if (matching.length === 0) return false;
  // Converting units can land a hair under the minimum, such as 1609.344 m for a mile.
  return !minimum || getPledgeAmount(matching, minimum.unit) >= minimum.amount - 0.001;
}

/** The pledge with its progress worked out, for a member whose current week is `currentWeekId`. */
export function toCrewPledge(pledge: CrewPledgeDoc, currentWeekId: string): CrewPledge {
  const { pledgeId, uid, exercises, minimum, timesPerWeek, weeks, startWeekId, days, closedThroughWeekId, deloadWeekIds } = pledge;
  const weekIds = Array.from({ length: weeks }, (_, index) => addWeeks(startWeekId, index));
  const isKept = (weekId: string) => (days[weekId]?.length ?? 0) >= timesPerWeek;
  const closedWeekIds = weekIds.filter((weekId) => closedThroughWeekId !== null && weekId <= closedThroughWeekId);
  const weeksKept = closedWeekIds.filter(isKept).length;
  // Rule: a deload week never counts against the member.
  const weeksMissed = closedWeekIds.filter((weekId) => !isKept(weekId) && !deloadWeekIds.includes(weekId)).length;
  const weekNumber = weekIds.filter((weekId) => weekId <= currentWeekId).length;

  return {
    pledgeId, uid, exercises, minimum, timesPerWeek, weeks, startWeekId, weekNumber, weeksKept,
    daysThisWeek: weekNumber > 0 ? days[weekIds[weekNumber - 1]]?.length ?? 0 : 0,
    weeksCounted: weeksKept + weeksMissed,
    isFinished: pledge.finishedAt !== null,
  };
}

/** The crew's active pledges, then ones finished in the past 30 days, newest first. */
export async function getCrewPledges(crew: Crew, now: Date): Promise<CrewPledge[]> {
  const snapshot = await pledges.where("crewId", "==", crew.crewId).get();
  const shown = snapshot.docs
    .map((doc) => doc.data() as CrewPledgeDoc)
    .filter(({ uid, finishedAt }) => crew.memberUids.includes(uid)
      && (!finishedAt || now.getTime() - finishedAt.toMillis() < FINISHED_SHOWN_MS))
    .sort((a, b) => Number(!!a.finishedAt) - Number(!!b.finishedAt)
      || b.createdAt.toMillis() - a.createdAt.toMillis());

  return Promise.all(shown.map(async (pledge) => {
    const homeTimezone = (await db.doc(`users/${pledge.uid}`).get()).get("homeTimezone") ?? "UTC";
    return toCrewPledge(pledge, handleGetWeekId(now, homeTimezone));
  }));
}

/** The member's active pledges that this workout counts toward. */
async function getPledgesMetBy(workout: Workout): Promise<CrewPledgeDoc[]> {
  const active = await getActivePledges(workout.uid).get();
  return active.docs
    .map((doc) => doc.data() as CrewPledgeDoc)
    .filter((pledge) => isPledgeWeek(pledge, workout.weekId) && isPledgeMet(pledge, workout.exercises));
}

/** Counts the workout's day toward each of the member's pledges it meets. */
export async function recordPledgeDays(workout: Workout): Promise<void> {
  const met = await getPledgesMetBy(workout);
  // A second workout on the same day adds nothing.
  await Promise.all(met.map(({ pledgeId }) => pledgeRef(pledgeId).update({
    [`days.${workout.weekId}`]: FieldValue.arrayUnion(workout.localDateKey),
  })));
}

/** The pledges this workout counted toward, for the Workout Complete screen. */
export async function getWorkoutPledges(workout: Workout): Promise<WorkoutPledge[]> {
  const { weekId, localDateKey } = workout;
  const met = await getPledgesMetBy(workout);
  const results = await Promise.all(met.map(async (pledge) => {
    const crew = (await db.doc(`crews/${pledge.crewId}`).get()).data() as Crew | undefined;
    if (!crew) return [];
    // recordPledgeDays may not have run yet, so include this workout's day here too.
    const weekDays = [...new Set([...(pledge.days[weekId] ?? []), localDateKey])];
    const updated = { ...pledge, days: { ...pledge.days, [weekId]: weekDays } };
    return [{ crewName: crew.name, pledge: toCrewPledge(updated, weekId) }];
  }));
  return results.flat();
}

/** Updates the member's pledges when one of their weeks closes, and finishes any whose last week it was. */
export async function closePledgeWeeks(uid: string, weekId: string, isDeloadWeek: boolean, now: Timestamp): Promise<void> {
  const active = await getActivePledges(uid).get();
  for (const { ref } of active.docs) {
    await db.runTransaction(async (tx) => {
      const pledge = (await tx.get(ref)).data() as CrewPledgeDoc | undefined;
      if (!pledge || pledge.finishedAt || weekId < pledge.startWeekId) return;
      if (pledge.closedThroughWeekId && pledge.closedThroughWeekId >= weekId) return;
      const crew = (await tx.get(db.doc(`crews/${pledge.crewId}`))).data() as Crew | undefined;
      const profile = await tx.get(db.doc(`publicProfiles/${uid}`));

      const closed: CrewPledgeDoc = {
        ...pledge,
        closedThroughWeekId: weekId,
        deloadWeekIds: isDeloadWeek ? [...pledge.deloadWeekIds, weekId] : pledge.deloadWeekIds,
        finishedAt: weekId >= getLastWeekId(pledge) ? now : null,
      };
      tx.set(ref, closed);

      const { isFinished, weeksKept, weeksCounted } = toCrewPledge(closed, weekId);
      // Rule: only a pledge kept every counted week is announced.
      if (!crew || !isFinished || weeksKept === 0 || weeksKept < weeksCounted) return;
      const post = getPledgePost(crew, closed, profile.get("displayName") ?? "BuiltMode member", weeksKept, now);
      tx.set(db.doc(`feedItems/${post.feedItemId}`), post);
    });
  }
}

/** The feed post for a kept pledge. The crew is its author, and only members can see it. */
function getPledgePost(crew: Crew, pledge: CrewPledgeDoc, displayName: string, weeksKept: number, now: Timestamp): FeedItem {
  return {
    feedItemId: pledgePostId(pledge.pledgeId),
    actorUid: crew.crewId, actorUsername: "", actorDisplayName: crew.name, actorAvatarUrl: null,
    type: "crew_pledge", visibility: "friends",
    pledge: { uid: pledge.uid, displayName, sentence: getPledgeSentence(pledge), weeksKept },
    workoutType: null, workoutName: null, durationSeconds: null, exerciseCount: null, totalSets: null,
    isPracticeWeek: false, completedAt: now, weekId: getLastWeekId(pledge), localDateKey: null, modeScore: null,
    weeklyTargetDays: null, weeklyProgress: null, currentWeekStreak: null, caption: null, photoUrl: null,
    respectCount: 0, createdAt: now, updatedAt: now,
  };
}

/** Deletes a departed member's pledges to the crew, along with their posts in everyone's feed. */
export async function deletePledges(crewId: string, uid: string, memberUids: string[]): Promise<void> {
  const snapshot = await pledges.where("uid", "==", uid).where("crewId", "==", crewId).get();
  for (const { id, ref } of snapshot.docs) {
    const postId = pledgePostId(id);
    await Promise.all(memberUids.map((memberUid) => db.doc(`userFeeds/${memberUid}/items/${postId}`).delete()));
    // Also deletes the post's respects. The pledge goes last, so a retry can still find it.
    await db.recursiveDelete(db.doc(`feedItems/${postId}`));
    await ref.delete();
  }
}
