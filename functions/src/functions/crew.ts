import {
  cancelCrewInviteRequestSchema,
  createCrewRequestSchema,
  crewIdRequestSchema,
  getCrewInviteOptionsRequestSchema,
  getSharedCrewsRequestSchema,
  getWorkoutPledgesRequestSchema,
  inviteToCrewRequestSchema,
  leaveCrewRequestSchema,
  makePledgeRequestSchema,
  nudgeCrewMemberRequestSchema,
  removeCrewMemberRequestSchema,
  respondToCrewInviteRequestSchema,
  setCrewWorkoutRequestSchema,
  transferCrewOwnershipRequestSchema,
  updateCrewRequestSchema,
} from "@builtmode/shared/schemas/crew";
import {
  CREW_INVITE_EXPIRY_DAYS,
  CREW_MAX_MEMBERS,
  CREW_MAX_PER_USER,
  CREW_REINVITE_COOLDOWN_DAYS,
  CreateCrewResponse,
  Crew,
  CrewDetails,
  CrewInvite,
  CrewInviteOptions,
  CrewMember,
  CrewMemberDetails,
  CrewNudge,
  CrewPledgeDoc,
  CrewProgress,
  CrewRecapDoc,
  CrewRecapMemberWeek,
  CrewWeeklyRecap,
  CrewWeekStatus,
  CrewWorkoutDoc,
  PendingCrewInvite,
  SharedCrew,
  WorkoutPledge,
} from "@builtmode/shared/types/crew";
import { getPledgeSentence } from "@builtmode/shared";
import { randomUUID } from "crypto";
import { DocumentReference, Timestamp, Transaction } from "firebase-admin/firestore";
import { HttpsError, onCall } from "firebase-functions/v2/https";
import { getTemplate } from "../firestore/template.js";
import { db } from "../lib/firebaseAdmin.js";
import { assertAccountActive, isAccountDeleting } from "../services/accountDeletionGuard.js";
import {
  notifyNewCrewOwner,
  planCrewAfterLeaving,
  readPendingInvites,
  writeCrewDeletion,
} from "../services/crewMembership.js";
import { getActivePledges, getCrewPledges, getWorkoutPledges as findWorkoutPledges, pledgeRef } from "../services/crewPledges.js";
import { getCrewHistory, summarizeRecap } from "../services/crewRecap.js";
import { copyExercisesForCrew, crewWorkoutRef, getCrewWorkout } from "../services/crewWorkout.js";
import { sendInboxNotification, sendPushNotificationToUser } from "../services/notificationService.js";
import type { Workout } from "../types/workout.js";
import { addWeeks, subtractWeeks } from "../utils/time.js";
import { handleGetWeekId } from "../utils/weekId.js";

const DAY_MS = 24 * 60 * 60 * 1000;
// One message for every reason an invitee is refused, so a refusal never reveals a block.
const CANT_INVITE_MESSAGE = "One or more of these friends can't be invited to this crew right now.";
const CREW_UNAVAILABLE_MESSAGE = "This crew is no longer available.";

// ---------- Small helpers ----------

function requireUid(uid: string | undefined): string {
  if (!uid) throw new HttpsError("unauthenticated", "User must be signed in.");
  return uid;
}

// Any of the shared Zod request schemas.
type RequestSchema<T> = { safeParse(input: unknown): { success: true; data: T } | { success: false } };

function parseInput<T>(schema: RequestSchema<T>, input: unknown, message: string): T {
  const parsed = schema.safeParse(input);
  if (!parsed.success) throw new HttpsError("invalid-argument", message);
  return parsed.data;
}

const crewRef = (crewId: string) => db.doc(`crews/${crewId}`);
const inviteRef = (crewId: string, inviteeUid: string) => db.doc(`crewInvites/${crewId}_${inviteeUid}`);
const displayNameOf = (data: FirebaseFirestore.DocumentData | undefined) => data?.displayName ?? "A friend";

async function getCrew(tx: Transaction, crewId: string): Promise<Crew> {
  const crew = (await tx.get(crewRef(crewId))).data() as Crew | undefined;
  if (!crew) throw new HttpsError("not-found", CREW_UNAVAILABLE_MESSAGE);
  return crew;
}

function assertMember(crew: Crew, uid: string) {
  // Same message as a missing crew, so non-members learn nothing about it.
  if (!crew.memberUids.includes(uid)) throw new HttpsError("not-found", CREW_UNAVAILABLE_MESSAGE);
}

function assertOwner(crew: Crew, uid: string) {
  assertMember(crew, uid);
  if (crew.ownerUid !== uid) throw new HttpsError("permission-denied", "Only the crew owner can do this.");
}

function isOpenInvite(invite: CrewInvite | undefined, now: Timestamp): boolean {
  return invite?.status === "pending" && invite.expiresAt.toMillis() > now.toMillis();
}

/** The people in `otherUids` that `uid` is not friends with. */
async function getMissingFriendships(tx: Transaction, uid: string, otherUids: string[]): Promise<string[]> {
  const others = otherUids.filter((other) => other !== uid);
  if (others.length === 0) return [];
  const snapshots = await tx.getAll(...others.map((other) => db.doc(`users/${uid}/friends/${other}`)));
  return others.filter((_, index) => !snapshots[index].exists);
}

async function countCrewsForUser(tx: Transaction, uid: string): Promise<number> {
  return (await tx.get(db.collection("crews").where("memberUids", "array-contains", uid))).size;
}

async function countOpenInvites(tx: Transaction, crewId: string, now: Timestamp): Promise<number> {
  const invites = await readPendingInvites(tx, crewId);
  return invites.filter((doc) => isOpenInvite(doc.data() as CrewInvite, now)).length;
}

/**
 * Throws unless `inviteeUid` can be invited. Rule: the invitee must be friends with
 * every current member. Friendship also rules out a block, because blocking removes
 * the friendship and a blocked person can't send a new friend request.
 */
async function assertCanInvite(tx: Transaction, crew: Pick<Crew, "crewId" | "memberUids">, inviteeUid: string, now: Timestamp) {
  if (crew.memberUids.includes(inviteeUid)) throw new HttpsError("already-exists", "That friend is already in this crew.");
  if (await isAccountDeleting(inviteeUid, tx)) throw new HttpsError("failed-precondition", CANT_INVITE_MESSAGE);
  if (!(await tx.get(db.doc(`users/${inviteeUid}`))).exists) throw new HttpsError("failed-precondition", CANT_INVITE_MESSAGE);

  const invite = (await tx.get(inviteRef(crew.crewId, inviteeUid))).data() as CrewInvite | undefined;
  if (isOpenInvite(invite, now)) throw new HttpsError("already-exists", "That friend has already been invited.");
  const declinedRecently = invite?.status === "declined" && invite.respondedAt
    && now.toMillis() - invite.respondedAt.toMillis() < CREW_REINVITE_COOLDOWN_DAYS * DAY_MS;
  if (declinedRecently) throw new HttpsError("failed-precondition", CANT_INVITE_MESSAGE);

  if ((await getMissingFriendships(tx, inviteeUid, crew.memberUids)).length > 0) {
    throw new HttpsError("failed-precondition", CANT_INVITE_MESSAGE);
  }
  if (await countCrewsForUser(tx, inviteeUid) >= CREW_MAX_PER_USER) {
    throw new HttpsError("failed-precondition", CANT_INVITE_MESSAGE);
  }
}

function writeInvite(tx: Transaction, crewId: string, inviterUid: string, inviteeUid: string, now: Timestamp) {
  const invite: CrewInvite = {
    inviteId: `${crewId}_${inviteeUid}`,
    crewId,
    inviterUid,
    inviteeUid,
    status: "pending",
    createdAt: now,
    updatedAt: now,
    expiresAt: Timestamp.fromMillis(now.toMillis() + CREW_INVITE_EXPIRY_DAYS * DAY_MS),
    respondedAt: null,
  };
  // Replaces an earlier declined, cancelled or expired invitation to the same crew.
  tx.set(inviteRef(crewId, inviteeUid), invite);
}

async function notifyInvitees(crewId: string, crewName: string, inviterUid: string, inviterName: string, inviteeUids: string[]) {
  await Promise.all(inviteeUids.map((inviteeUid) => sendPushNotificationToUser({
    recipientUid: inviteeUid,
    title: "Crew invitation",
    body: `${inviterName} invited you to join ${crewName}.`,
    type: "crew_invite",
    data: { crewId, fromUid: inviterUid, targetUid: inviteeUid, screen: "crews" },
  })));
}

// ---------- Create, edit, delete ----------

export async function handleCreateCrew(callerUid: string | undefined, input: unknown): Promise<CreateCrewResponse> {
  const uid = requireUid(callerUid);
  const { name, description, inviteeUids } = parseInput(createCrewRequestSchema, input,
    "Give your crew a name and invite at least one friend.");
  if (inviteeUids.includes(uid)) throw new HttpsError("invalid-argument", "You can't invite yourself.");

  const ref = db.collection("crews").doc();
  let ownerName = "";

  await db.runTransaction(async (tx) => {
    await assertAccountActive(uid, tx);
    const owner = await tx.get(db.doc(`users/${uid}`));
    if (!owner.exists) throw new HttpsError("failed-precondition", "Finish setting up your profile first.");
    ownerName = displayNameOf(owner.data());
    if (await countCrewsForUser(tx, uid) >= CREW_MAX_PER_USER) {
      throw new HttpsError("resource-exhausted", `You can be in up to ${CREW_MAX_PER_USER} crews.`);
    }

    const now = Timestamp.now();
    for (const inviteeUid of inviteeUids) {
      await assertCanInvite(tx, { crewId: ref.id, memberUids: [uid] }, inviteeUid, now);
    }

    const crew: Crew = {
      crewId: ref.id,
      name,
      description,
      ownerUid: uid,
      memberUids: [uid],
      members: { [uid]: { role: "owner", joinedAt: now } },
      memberCount: 1,
      createdAt: now,
      updatedAt: now,
    };
    tx.create(ref, crew);
    for (const inviteeUid of inviteeUids) writeInvite(tx, ref.id, uid, inviteeUid, now);
  });

  await notifyInvitees(ref.id, name, uid, ownerName, inviteeUids);
  return { crewId: ref.id };
}

export async function handleUpdateCrew(callerUid: string | undefined, input: unknown): Promise<void> {
  const uid = requireUid(callerUid);
  const { crewId, name, description } = parseInput(updateCrewRequestSchema, input, "Check the crew name and description.");

  await db.runTransaction(async (tx) => {
    await assertAccountActive(uid, tx);
    assertOwner(await getCrew(tx, crewId), uid);
    tx.update(crewRef(crewId), { name, description, updatedAt: Timestamp.now() });
  });
}

export async function handleDeleteCrew(callerUid: string | undefined, input: unknown): Promise<void> {
  const uid = requireUid(callerUid);
  const { crewId } = parseInput(crewIdRequestSchema, input, "Choose a crew.");
  let crew: Crew | undefined;

  await db.runTransaction(async (tx) => {
    await assertAccountActive(uid, tx);
    crew = await getCrew(tx, crewId);
    assertOwner(crew, uid);
    writeCrewDeletion(tx, crewId, await readPendingInvites(tx, crewId));
  });

  const deleted = crew!;
  await Promise.all(deleted.memberUids.filter((memberUid) => memberUid !== uid).map((memberUid) =>
    sendInboxNotification({
      recipientUid: memberUid,
      title: "Crew deleted",
      body: `${deleted.name} was deleted by its owner.`,
      type: "crew_deleted",
      data: { crewId, fromUid: uid, targetUid: memberUid },
    })));
}

// ---------- Invitations ----------

export async function handleInviteToCrew(callerUid: string | undefined, input: unknown): Promise<void> {
  const uid = requireUid(callerUid);
  const { crewId, inviteeUids } = parseInput(inviteToCrewRequestSchema, input, "Choose at least one friend to invite.");
  let crewName = "";
  let inviterName = "";

  await db.runTransaction(async (tx) => {
    await assertAccountActive(uid, tx);
    const crew = await getCrew(tx, crewId);
    assertOwner(crew, uid);
    crewName = crew.name;
    inviterName = displayNameOf((await tx.get(db.doc(`users/${uid}`))).data());

    const now = Timestamp.now();
    // Pending invitations hold a spot, so a crew can never end up over the limit.
    const spotsUsed = crew.memberCount + await countOpenInvites(tx, crewId, now);
    if (spotsUsed + inviteeUids.length > CREW_MAX_MEMBERS) {
      throw new HttpsError("resource-exhausted", `A crew can have up to ${CREW_MAX_MEMBERS} people, including invitations.`);
    }
    for (const inviteeUid of inviteeUids) await assertCanInvite(tx, crew, inviteeUid, now);
    for (const inviteeUid of inviteeUids) writeInvite(tx, crewId, uid, inviteeUid, now);
  });

  await notifyInvitees(crewId, crewName, uid, inviterName, inviteeUids);
}

export async function handleCancelCrewInvite(callerUid: string | undefined, input: unknown): Promise<void> {
  const uid = requireUid(callerUid);
  const { crewId, inviteeUid } = parseInput(cancelCrewInviteRequestSchema, input, "Choose an invitation.");

  await db.runTransaction(async (tx) => {
    await assertAccountActive(uid, tx);
    assertOwner(await getCrew(tx, crewId), uid);
    const invite = (await tx.get(inviteRef(crewId, inviteeUid))).data() as CrewInvite | undefined;
    if (invite?.status !== "pending") return; // Already answered or closed: nothing to cancel.
    tx.update(inviteRef(crewId, inviteeUid), { status: "cancelled", updatedAt: Timestamp.now() });
  });
}

export async function handleRespondToCrewInvite(
  callerUid: string | undefined,
  input: unknown,
): Promise<{ status: "joined" | "declined" }> {
  const uid = requireUid(callerUid);
  const { crewId, accept } = parseInput(respondToCrewInviteRequestSchema, input, "Choose an invitation.");
  let crewName = "";
  let ownerUid = "";
  let joinerName = "";
  let joined = false;

  await db.runTransaction(async (tx) => {
    await assertAccountActive(uid, tx);
    const now = Timestamp.now();
    const invite = (await tx.get(inviteRef(crewId, uid))).data() as CrewInvite | undefined;
    if (!isOpenInvite(invite, now)) throw new HttpsError("not-found", "This invitation is no longer available.");
    const crew = (await tx.get(crewRef(crewId))).data() as Crew | undefined;
    if (!crew) throw new HttpsError("not-found", "This invitation is no longer available.");

    if (!accept) {
      tx.update(inviteRef(crewId, uid), { status: "declined", respondedAt: now, updatedAt: now });
      return;
    }

    // Friendships can change after the invitation was sent, so check them again here.
    const missingUids = await getMissingFriendships(tx, uid, crew.memberUids);
    if (missingUids.length > 0) {
      throw new HttpsError("failed-precondition", "You need to be friends with every member to join.", { missingUids });
    }
    if (await countCrewsForUser(tx, uid) >= CREW_MAX_PER_USER) {
      throw new HttpsError("resource-exhausted", `You're in the maximum of ${CREW_MAX_PER_USER} crews.`);
    }
    if (crew.memberCount >= CREW_MAX_MEMBERS) throw new HttpsError("resource-exhausted", "This crew is full.");

    const joiner = await tx.get(db.doc(`users/${uid}`));
    joinerName = displayNameOf(joiner.data());
    crewName = crew.name;
    ownerUid = crew.ownerUid;
    joined = true;

    const newMember: CrewMember = { role: "member", joinedAt: now };
    tx.update(crewRef(crewId), {
      memberUids: [...crew.memberUids, uid],
      members: { ...crew.members, [uid]: newMember },
      memberCount: crew.memberCount + 1,
      updatedAt: now,
    });
    tx.update(inviteRef(crewId, uid), { status: "accepted", respondedAt: now, updatedAt: now });
  });

  if (joined) {
    await sendPushNotificationToUser({
      recipientUid: ownerUid,
      title: "Crew invitation accepted",
      body: `${joinerName} joined ${crewName}.`,
      type: "crew_invite_accepted",
      data: { crewId, fromUid: uid, targetUid: ownerUid, screen: "crews" },
    });
  }
  return { status: accept ? "joined" : "declined" };
}

// ---------- Membership changes ----------

export async function handleLeaveCrew(callerUid: string | undefined, input: unknown): Promise<void> {
  const uid = requireUid(callerUid);
  const { crewId, newOwnerUid } = parseInput(leaveCrewRequestSchema, input, "Choose a crew.");
  let crewName = "";
  let promotedUid: string | null = null;

  await db.runTransaction(async (tx) => {
    await assertAccountActive(uid, tx);
    const crew = await getCrew(tx, crewId);
    assertMember(crew, uid);
    crewName = crew.name;

    // Rule: an owner who leaves picks the next owner. Only a sole member leaves without one.
    if (crew.ownerUid === uid && crew.memberCount > 1) {
      if (!newOwnerUid || newOwnerUid === uid || !crew.memberUids.includes(newOwnerUid)) {
        throw new HttpsError("invalid-argument", "Choose a new owner before leaving.");
      }
    }

    const plan = planCrewAfterLeaving(crew, uid, newOwnerUid);
    if (plan.kind === "delete") {
      writeCrewDeletion(tx, crewId, await readPendingInvites(tx, crewId));
      return;
    }
    tx.update(crewRef(crewId), plan.update);
    promotedUid = plan.newOwnerUid;
  });

  if (promotedUid) await notifyNewCrewOwner(crewId, crewName, promotedUid);
}

export async function handleRemoveCrewMember(callerUid: string | undefined, input: unknown): Promise<void> {
  const uid = requireUid(callerUid);
  const { crewId, memberUid } = parseInput(removeCrewMemberRequestSchema, input, "Choose a member.");
  if (memberUid === uid) throw new HttpsError("invalid-argument", "Use Leave crew to remove yourself.");
  let crewName = "";

  await db.runTransaction(async (tx) => {
    await assertAccountActive(uid, tx);
    const crew = await getCrew(tx, crewId);
    assertOwner(crew, uid);
    if (!crew.memberUids.includes(memberUid)) throw new HttpsError("not-found", "That person isn't in this crew.");
    crewName = crew.name;

    // The owner stays, so the crew is never left empty and keeps its owner.
    const plan = planCrewAfterLeaving(crew, memberUid);
    if (plan.kind === "update") tx.update(crewRef(crewId), plan.update);
  });

  await sendInboxNotification({
    recipientUid: memberUid,
    title: "Crew update",
    body: `You're no longer in ${crewName}.`,
    type: "crew_removed",
    data: { crewId, fromUid: uid, targetUid: memberUid },
  });
}

export async function handleTransferCrewOwnership(callerUid: string | undefined, input: unknown): Promise<void> {
  const uid = requireUid(callerUid);
  const { crewId, newOwnerUid } = parseInput(transferCrewOwnershipRequestSchema, input, "Choose the new owner.");
  if (newOwnerUid === uid) throw new HttpsError("invalid-argument", "You already own this crew.");
  let crewName = "";

  await db.runTransaction(async (tx) => {
    await assertAccountActive(uid, tx);
    const crew = await getCrew(tx, crewId);
    assertOwner(crew, uid);
    if (!crew.memberUids.includes(newOwnerUid)) throw new HttpsError("not-found", "That person isn't in this crew.");
    crewName = crew.name;

    tx.update(crewRef(crewId), {
      ownerUid: newOwnerUid,
      members: {
        ...crew.members,
        [uid]: { ...crew.members[uid], role: "member" },
        [newOwnerUid]: { ...crew.members[newOwnerUid], role: "owner" },
      },
      updatedAt: Timestamp.now(),
    });
  });

  await notifyNewCrewOwner(crewId, crewName, newOwnerUid);
}

// ---------- Reads for the app ----------

type ProfileFields = { displayName: string; username: string; avatarUrl: string | null };

async function getProfile(uid: string): Promise<ProfileFields> {
  const profile = (await db.doc(`publicProfiles/${uid}`).get()).data();
  return {
    displayName: profile?.displayName ?? "BuiltMode member",
    username: profile?.username ?? "",
    avatarUrl: profile?.avatarUrl ?? null,
  };
}

const nudgeRef = (nudgerUid: string, memberUid: string, weekId: string) =>
  db.doc(`crewNudges/${nudgerUid}_${memberUid}_${weekId}`);

/** A member can be nudged during an official, non-deload week until they meet their target. */
function isNudgeableWeek(week: FirebaseFirestore.DocumentData | undefined): boolean {
  return !!week?.isOfficialWeek && !week.isDeloadWeek && !week.metTargetThisWeek;
}

/** One member's row on Crew Details: their own current week, in their own home time zone. */
async function getMemberDetails(uid: string, member: CrewMember, now: Date, viewerUid: string): Promise<CrewMemberDetails> {
  const [profile, userSnapshot, statsSnapshot] = await Promise.all([
    getProfile(uid),
    db.doc(`users/${uid}`).get(),
    db.doc(`userStats/${uid}`).get(),
  ]);
  const user = userSnapshot.data();
  const stats = statsSnapshot.data();

  let week: FirebaseFirestore.DocumentData | undefined;
  let nudgedByMe = false;
  if (typeof user?.homeTimezone === "string") {
    const weekId = handleGetWeekId(now, user.homeTimezone);
    week = (await db.doc(`userWeekAggregates/${uid}_${weekId}`).get()).data();
    if (uid !== viewerUid) nudgedByMe = (await nudgeRef(viewerUid, uid, weekId).get()).exists;
  }

  return {
    uid,
    ...profile,
    role: member.role,
    joinedAtMs: member.joinedAt.toMillis(),
    weeklyTargetDays: week?.weeklyTargetDays ?? user?.weeklyTargetDays ?? 0,
    activeDays: week?.activeDaysThisWeek ?? 0,
    metTarget: week?.metTargetThisWeek ?? false,
    isDeloadWeek: week?.isDeloadWeek ?? false,
    isPracticeWeek: !week?.isOfficialWeek,
    // The score stays null until the first official workout, so an official week without one counts as 0.
    modeScore: stats?.modeScore ?? (week?.isOfficialWeek ? 0 : null),
    streakWeeks: stats?.currentWeekStreak ?? 0,
    canNudge: uid !== viewerUid && !nudgedByMe && isNudgeableWeek(week),
    nudgedByMe,
  };
}

/** Rule: the owner first, then alphabetical. Never sorted by progress. */
function sortOwnerFirst(members: { uid: string; displayName: string }[], ownerUid: string): void {
  members.sort((a, b) =>
    Number(b.uid === ownerUid) - Number(a.uid === ownerUid) || a.displayName.localeCompare(b.displayName));
}

/** The crew, if the caller is in it. Anyone else gets the same error as for a crew that doesn't exist. */
async function getCrewForMember(uid: string, crewId: string): Promise<Crew> {
  const crew = (await crewRef(crewId).get()).data() as Crew | undefined;
  if (!crew) throw new HttpsError("not-found", CREW_UNAVAILABLE_MESSAGE);
  assertMember(crew, uid);
  return crew;
}

const RECAP_SHOWN_DAYS = 7;

/** Last week's recap for the crew screen, or null when none was built in the past 7 days. */
async function getLastWeekRecap(crew: Crew, now: Date): Promise<CrewWeeklyRecap | null> {
  const snapshot = await crewRef(crew.crewId).collection("recaps").orderBy("weekId", "desc").limit(2).get();
  const [latest, previous] = snapshot.docs.map((doc) => doc.data() as CrewRecapDoc);
  if (!latest || now.getTime() - latest.builtAt.toMillis() > RECAP_SHOWN_DAYS * DAY_MS) return null;

  // Only people still in the crew are shown, so someone who left or unfriended isn't.
  const isCurrentMember = (member: { uid: string }) => crew.memberUids.includes(member.uid);
  const memberWeeks = latest.members.filter(isCurrentMember);
  if (memberWeeks.length === 0) return null;
  const members = await Promise.all(memberWeeks.map(async (member) =>
    ({ ...member, displayName: (await getProfile(member.uid)).displayName })));
  sortOwnerFirst(members, crew.ownerUid);

  const crewWorkout = await getCrewWorkout(crew, latest.weekId);
  const finished = crewWorkout?.completions.filter(({ uid }) => memberWeeks.some((member) => member.uid === uid));

  const isWeekBefore = previous?.weekId === subtractWeeks(latest.weekId, 1);
  return {
    weekId: latest.weekId,
    members,
    summary: summarizeRecap(memberWeeks),
    previousSummary: isWeekBefore ? summarizeRecap(previous.members.filter(isCurrentMember)) : null,
    crewWorkout: crewWorkout && { name: crewWorkout.name, finishedCount: finished?.length ?? 0 },
  };
}

export async function handleGetCrewDetails(callerUid: string | undefined, input: unknown): Promise<CrewDetails> {
  const uid = requireUid(callerUid);
  const { crewId } = parseInput(crewIdRequestSchema, input, "Choose a crew.");
  await assertAccountActive(uid);
  const crew = await getCrewForMember(uid, crewId);

  const now = new Date();
  const members = await Promise.all(crew.memberUids.map((memberUid) =>
    getMemberDetails(memberUid, crew.members[memberUid], now, uid)));
  sortOwnerFirst(members, crew.ownerUid);

  // Practice and deload weeks don't count toward "members met target".
  const counted = members.filter((member) => !member.isPracticeWeek && !member.isDeloadWeek);

  const nowTimestamp = Timestamp.fromDate(now);
  const pendingSnapshot = await db.collection("crewInvites")
    .where("crewId", "==", crewId)
    .where("status", "==", "pending")
    .get();
  const openInvites = pendingSnapshot.docs
    .map((doc) => doc.data() as CrewInvite)
    .filter((invite) => isOpenInvite(invite, nowTimestamp));

  let pendingInvites: PendingCrewInvite[] | null = null;
  if (crew.ownerUid === uid) {
    pendingInvites = await Promise.all(openInvites.map(async (invite) => ({
      uid: invite.inviteeUid,
      ...await getProfile(invite.inviteeUid),
      invitedAtMs: invite.createdAt.toMillis(),
    })));
  }

  const homeTimezone = (await db.doc(`users/${uid}`).get()).get("homeTimezone");
  const crewWorkout = typeof homeTimezone === "string"
    ? await getCrewWorkout(crew, handleGetWeekId(now, homeTimezone))
    : null;

  const { streak, milestones } = await getCrewHistory(crew);
  return {
    crewId,
    name: crew.name,
    description: crew.description,
    ownerUid: crew.ownerUid,
    memberCount: crew.memberCount,
    members,
    summary: {
      membersCounted: counted.length,
      membersMetTarget: counted.filter((member) => member.metTarget).length,
      streakWeeks: streak?.currentWeeks ?? 0,
      bestStreakWeeks: streak?.bestWeeks ?? 0,
    },
    milestones: milestones ?? { fullWeeks: 0, targetsMet: 0, earned: [] },
    pendingInviteCount: openInvites.length,
    pendingInvites,
    crewWorkout,
    pledges: await getCrewPledges(crew, now),
    lastWeekRecap: await getLastWeekRecap(crew, now),
  };
}

function getWeekStatus(week: CrewRecapMemberWeek): CrewWeekStatus {
  if (week.isPracticeWeek) return "practice";
  if (week.isDeloadWeek) return "deload";
  return week.metTarget ? "met" : "missed";
}

/** The crew's finished weeks for the progress screen, from its saved recaps. */
export async function handleGetCrewProgress(callerUid: string | undefined, input: unknown): Promise<CrewProgress> {
  const uid = requireUid(callerUid);
  const { crewId } = parseInput(crewIdRequestSchema, input, "Choose a crew.");
  await assertAccountActive(uid);
  const crew = await getCrewForMember(uid, crewId);

  const members = await Promise.all(crew.memberUids.map(async (memberUid) =>
    ({ uid: memberUid, displayName: (await getProfile(memberUid)).displayName })));
  sortOwnerFirst(members, crew.ownerUid);

  const recaps = await crewRef(crewId).collection("recaps").orderBy("weekId").get();
  const weeks = recaps.docs.map((doc) => {
    const recap = doc.data() as CrewRecapDoc;
    const currentMembers = recap.members.filter((member) => crew.memberUids.includes(member.uid));
    return {
      weekId: recap.weekId,
      summary: summarizeRecap(recap.members),
      statuses: Object.fromEntries(currentMembers.map((member) => [member.uid, getWeekStatus(member)])),
    };
  });
  return { name: crew.name, members, weeks };
}

/** Reads many documents in groups, because one getAll call has a size limit. */
async function getAllInChunks(refs: DocumentReference[]) {
  const results: FirebaseFirestore.DocumentSnapshot[] = [];
  for (let start = 0; start < refs.length; start += 300) {
    results.push(...await db.getAll(...refs.slice(start, start + 300)));
  }
  return results;
}

/**
 * Powers the dimmed rows on Create Crew and Invite. It returns which of your friends
 * aren't friends with each other, so the app can update as you tick people without
 * asking the server again. The captions would show the same thing anyway.
 */
export async function handleGetCrewInviteOptions(callerUid: string | undefined, input: unknown): Promise<CrewInviteOptions> {
  const uid = requireUid(callerUid);
  const { crewId } = parseInput(getCrewInviteOptionsRequestSchema, input ?? {}, "Choose a crew.");
  await assertAccountActive(uid);

  const friendUids = (await db.collection(`users/${uid}/friends`).get()).docs.map((doc) => doc.id);

  // Friendship goes both ways, so each pair is read once.
  const pairs: [string, string][] = [];
  for (let i = 0; i < friendUids.length; i++) {
    for (let j = i + 1; j < friendUids.length; j++) pairs.push([friendUids[i], friendUids[j]]);
  }
  const pairSnapshots = await getAllInChunks(pairs.map(([a, b]) => db.doc(`users/${a}/friends/${b}`)));
  const notFriendsWith: Record<string, string[]> = Object.fromEntries(friendUids.map((friendUid) => [friendUid, []]));
  pairs.forEach(([a, b], index) => {
    if (pairSnapshots[index].exists) return;
    notFriendsWith[a].push(b);
    notFriendsWith[b].push(a);
  });

  let alreadyInCrewUids: string[] = [];
  let candidates = friendUids;
  const recentlyDeclined = new Set<string>();

  if (crewId) {
    const crew = (await crewRef(crewId).get()).data() as Crew | undefined;
    if (!crew) throw new HttpsError("not-found", CREW_UNAVAILABLE_MESSAGE);
    assertOwner(crew, uid);

    const now = Timestamp.now();
    const invites = friendUids.length > 0
      ? await getAllInChunks(friendUids.map((friendUid) => inviteRef(crewId, friendUid)))
      : [];
    const invitedUids = new Set<string>();
    invites.forEach((snapshot, index) => {
      const invite = snapshot.data() as CrewInvite | undefined;
      if (isOpenInvite(invite, now)) invitedUids.add(friendUids[index]);
      const declinedRecently = invite?.status === "declined" && invite.respondedAt
        && now.toMillis() - invite.respondedAt.toMillis() < CREW_REINVITE_COOLDOWN_DAYS * DAY_MS;
      if (declinedRecently) recentlyDeclined.add(friendUids[index]);
    });

    alreadyInCrewUids = [...crew.memberUids.filter((memberUid) => memberUid !== uid), ...invitedUids];
    candidates = friendUids.filter((friendUid) => !alreadyInCrewUids.includes(friendUid));
  }

  const unavailableUids: string[] = [];
  for (const friendUid of candidates) {
    const crewCount = (await db.collection("crews").where("memberUids", "array-contains", friendUid).count().get())
      .data().count;
    if (crewCount >= CREW_MAX_PER_USER || recentlyDeclined.has(friendUid) || await isAccountDeleting(friendUid)) {
      unavailableUids.push(friendUid);
    }
  }

  return { notFriendsWith, alreadyInCrewUids, unavailableUids };
}

/** For the confirmation shown before removing or blocking a friend. */
export async function handleGetSharedCrews(callerUid: string | undefined, input: unknown): Promise<SharedCrew[]> {
  const uid = requireUid(callerUid);
  const { otherUid } = parseInput(getSharedCrewsRequestSchema, input, "Choose a friend.");
  await assertAccountActive(uid);

  const crews = (await db.collection("crews").where("memberUids", "array-contains", uid).get()).docs
    .map((doc) => doc.data() as Crew)
    .filter((crew) => crew.memberUids.includes(otherUid));

  return Promise.all(crews.map(async (crew) => {
    const isOwner = crew.ownerUid === uid;
    const plan = planCrewAfterLeaving(crew, uid);
    const nextOwnerUid = isOwner && plan.kind === "update" ? plan.newOwnerUid : null;
    return {
      crewId: crew.crewId,
      name: crew.name,
      isOwner,
      nextOwnerDisplayName: nextOwnerUid ? (await getProfile(nextOwnerUid)).displayName : null,
    };
  }));
}

// ---------- Callable functions ----------

// ---------- Nudges ----------

const NUMBER_WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven"];

/** "You're one training day away from meeting your weekly target." */
export function getNudgeBody(nudgerName: string, daysRemaining: number): string {
  const count = NUMBER_WORDS[daysRemaining] ?? String(daysRemaining);
  const days = daysRemaining === 1 ? "training day" : "training days";
  return `${nudgerName} sent you a nudge. You're ${count} ${days} away from meeting your weekly target.`;
}

/**
 * Nudges a crewmate who hasn't met their target yet. Each person can nudge each
 * member once per the member's week, however many crews they share.
 */
export async function handleNudgeCrewMember(callerUid: string | undefined, input: unknown): Promise<void> {
  const uid = requireUid(callerUid);
  const { crewId, memberUid } = parseInput(nudgeCrewMemberRequestSchema, input, "Choose a member to nudge.");
  if (memberUid === uid) throw new HttpsError("invalid-argument", "You can't nudge yourself.");
  await assertAccountActive(uid);

  const daysRemaining = await db.runTransaction(async (tx) => {
    const crew = await getCrew(tx, crewId);
    assertMember(crew, uid);
    if (!crew.memberUids.includes(memberUid)) throw new HttpsError("failed-precondition", "They're no longer in this crew.");
    const member = (await tx.get(db.doc(`users/${memberUid}`))).data();
    if (await isAccountDeleting(memberUid, tx) || typeof member?.homeTimezone !== "string") {
      throw new HttpsError("failed-precondition", "They can't be nudged right now.");
    }
    const weekId = handleGetWeekId(new Date(), member.homeTimezone);
    const week = (await tx.get(db.doc(`userWeekAggregates/${memberUid}_${weekId}`))).data();
    if (!isNudgeableWeek(week)) throw new HttpsError("failed-precondition", "They can't be nudged right now.");
    const ref = nudgeRef(uid, memberUid, weekId);
    if ((await tx.get(ref)).exists) throw new HttpsError("already-exists", "You already nudged them this week.");

    const nudge: CrewNudge = { nudgerUid: uid, memberUid, weekId, crewId, createdAt: Timestamp.now() };
    tx.set(ref, nudge);
    return Math.max(1, (week?.weeklyTargetDays ?? 0) - (week?.activeDaysThisWeek ?? 0));
  });

  const nudgerName = (await getProfile(uid)).displayName.trim().split(/\s+/)[0];
  await sendPushNotificationToUser({
    recipientUid: memberUid,
    title: "Your crew is checking in.",
    body: getNudgeBody(nudgerName, daysRemaining),
    type: "crew_nudge",
    data: { crewId, fromUid: uid, targetUid: memberUid },
  });
}

// ---------- Crew workout ----------

/**
 * The owner picks one of their templates as the crew's workout for the week. They can
 * change it until someone finishes it. Only the week's first pick notifies the crew.
 */
export async function handleSetCrewWorkout(callerUid: string | undefined, input: unknown): Promise<void> {
  const uid = requireUid(callerUid);
  const { crewId, templateId } = parseInput(setCrewWorkoutRequestSchema, input, "Choose a template.");
  await assertAccountActive(uid);

  const { crew, name, isFirstPick } = await db.runTransaction(async (tx) => {
    const crew = await getCrew(tx, crewId);
    assertOwner(crew, uid);
    const template = await getTemplate(tx, templateId);
    if (!template || template.uid !== uid) throw new HttpsError("not-found", "This template is no longer available.");
    if (!template.exercises?.length) throw new HttpsError("failed-precondition", "Add an exercise to this template first.");
    const homeTimezone = (await tx.get(db.doc(`users/${uid}`))).get("homeTimezone");
    if (typeof homeTimezone !== "string") throw new HttpsError("failed-precondition", "Set your home time zone first.");

    const weekId = handleGetWeekId(new Date(), homeTimezone);
    const ref = crewWorkoutRef(crewId, weekId);
    const current = (await tx.get(ref)).data() as CrewWorkoutDoc | undefined;
    if (current && Object.keys(current.completions).length > 0) {
      throw new HttpsError("failed-precondition", "Someone already finished this week's workout, so it can't be changed.");
    }

    const crewWorkout: CrewWorkoutDoc = {
      crewId,
      weekId,
      pickId: randomUUID(),
      pickedByUid: uid,
      name: template.name?.trim() || "Crew Workout",
      workoutType: template.workoutType ?? "other",
      exercises: copyExercisesForCrew(template.exercises),
      completions: {},
      pickedAt: Timestamp.now(),
    };
    tx.set(ref, crewWorkout);
    return { crew, name: crewWorkout.name, isFirstPick: !current };
  });

  if (!isFirstPick) return;
  const otherUids = crew.memberUids.filter((memberUid) => memberUid !== uid);
  await Promise.all(otherUids.map((memberUid) => sendPushNotificationToUser({
    recipientUid: memberUid,
    title: crew.name,
    body: `This week's crew workout: ${name}.`,
    type: "crew_workout",
    data: { crewId, fromUid: uid, targetUid: memberUid },
  })));
}

// ---------- Pledges ----------

/** A member makes the crew a promise. It starts next Monday, and they can have one active pledge per crew. */
export async function handleMakePledge(callerUid: string | undefined, input: unknown): Promise<void> {
  const uid = requireUid(callerUid);
  const { crewId, ...terms } = parseInput(makePledgeRequestSchema, input, "Check your pledge and try again.");

  const crew = await db.runTransaction(async (tx) => {
    await assertAccountActive(uid, tx);
    const crew = await getCrew(tx, crewId);
    assertMember(crew, uid);
    if (!(await tx.get(getActivePledges(uid).where("crewId", "==", crewId))).empty) {
      throw new HttpsError("already-exists", "You already have a pledge with this crew.");
    }

    const user = await tx.get(db.doc(`users/${uid}`));
    const homeTimezone = user.get("homeTimezone");
    if (typeof homeTimezone !== "string") throw new HttpsError("failed-precondition", "Set your home time zone first.");
    // A target change that's waiting also starts next Monday, so it's the one that applies.
    const weeklyTarget = user.get("pendingWeeklyTargetDays") ?? user.get("weeklyTargetDays");
    if (terms.timesPerWeek > weeklyTarget) {
      throw new HttpsError("failed-precondition", `Your weekly target is ${weeklyTarget} days, so pledge up to ${weeklyTarget} times a week.`);
    }

    const pledge: CrewPledgeDoc = {
      ...terms,
      pledgeId: randomUUID(),
      crewId,
      uid,
      startWeekId: addWeeks(handleGetWeekId(new Date(), homeTimezone), 1),
      days: {},
      closedThroughWeekId: null,
      deloadWeekIds: [],
      createdAt: Timestamp.now(),
      finishedAt: null,
    };
    tx.set(pledgeRef(pledge.pledgeId), pledge);
    return crew;
  });

  const { displayName } = await getProfile(uid);
  await Promise.all(crew.memberUids.filter((memberUid) => memberUid !== uid).map((memberUid) => sendInboxNotification({
    recipientUid: memberUid,
    title: crew.name,
    body: `${displayName} made a pledge: ${getPledgeSentence(terms)}.`,
    type: "crew_pledge",
    data: { crewId, fromUid: uid, targetUid: memberUid },
  })));
}

/** Cancels the caller's pledge before it starts, or ends it early. Either way it's simply removed. */
export async function handleEndPledge(callerUid: string | undefined, input: unknown): Promise<void> {
  const uid = requireUid(callerUid);
  const { crewId } = parseInput(crewIdRequestSchema, input, "Choose a crew.");
  await assertAccountActive(uid);
  const active = await getActivePledges(uid).where("crewId", "==", crewId).get();
  await Promise.all(active.docs.map((pledge) => pledge.ref.delete()));
}

/** The pledges one of the caller's own workouts counted toward. */
export async function handleGetWorkoutPledges(callerUid: string | undefined, input: unknown): Promise<WorkoutPledge[]> {
  const uid = requireUid(callerUid);
  const { sessionId } = parseInput(getWorkoutPledgesRequestSchema, input, "Choose a workout.");
  const workout = (await db.doc(`workouts/${sessionId}`).get()).data() as Workout | undefined;
  if (workout?.uid !== uid) throw new HttpsError("not-found", "Workout not found.");
  return findWorkoutPledges(workout);
}

export const createCrew = onCall((request) => handleCreateCrew(request.auth?.uid, request.data));
export const updateCrew = onCall((request) => handleUpdateCrew(request.auth?.uid, request.data));
export const deleteCrew = onCall((request) => handleDeleteCrew(request.auth?.uid, request.data));
export const inviteToCrew = onCall((request) => handleInviteToCrew(request.auth?.uid, request.data));
export const cancelCrewInvite = onCall((request) => handleCancelCrewInvite(request.auth?.uid, request.data));
export const respondToCrewInvite = onCall((request) => handleRespondToCrewInvite(request.auth?.uid, request.data));
export const leaveCrew = onCall((request) => handleLeaveCrew(request.auth?.uid, request.data));
export const removeCrewMember = onCall((request) => handleRemoveCrewMember(request.auth?.uid, request.data));
export const transferCrewOwnership = onCall((request) => handleTransferCrewOwnership(request.auth?.uid, request.data));
export const getCrewDetails = onCall((request) => handleGetCrewDetails(request.auth?.uid, request.data));
export const getCrewProgress = onCall((request) => handleGetCrewProgress(request.auth?.uid, request.data));
export const getCrewInviteOptions = onCall((request) => handleGetCrewInviteOptions(request.auth?.uid, request.data));
export const nudgeCrewMember = onCall((request) => handleNudgeCrewMember(request.auth?.uid, request.data));
export const setCrewWorkout = onCall((request) => handleSetCrewWorkout(request.auth?.uid, request.data));
export const makePledge = onCall((request) => handleMakePledge(request.auth?.uid, request.data));
export const endPledge = onCall((request) => handleEndPledge(request.auth?.uid, request.data));
export const getWorkoutPledges = onCall((request) => handleGetWorkoutPledges(request.auth?.uid, request.data));
export const getSharedCrews = onCall((request) => handleGetSharedCrews(request.auth?.uid, request.data));
