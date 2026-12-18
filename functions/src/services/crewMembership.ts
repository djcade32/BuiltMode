import { Crew, CrewMember } from "@builtmode/shared/types/crew";
import { QueryDocumentSnapshot, Timestamp, Transaction } from "firebase-admin/firestore";
import { db } from "../lib/firebaseAdmin.js";

/** What happens to a crew when one member leaves it, worked out before anything is written. */
export type CrewAfterLeaving =
  | { kind: "delete" }
  | { kind: "update"; update: Partial<Crew>; newOwnerUid: string | null };

/**
 * Removes one member from a crew's data. A crew left empty is deleted. When the
 * owner leaves, ownership goes to `chosenOwnerUid`, or else to the member who
 * has been in the crew longest.
 */
export function planCrewAfterLeaving(crew: Crew, leavingUid: string, chosenOwnerUid?: string): CrewAfterLeaving {
  const remainingUids = crew.memberUids.filter((uid) => uid !== leavingUid);
  if (remainingUids.length === 0) return { kind: "delete" };

  const members: Record<string, CrewMember> = {};
  for (const uid of remainingUids) members[uid] = crew.members[uid];

  let ownerUid = crew.ownerUid;
  let newOwnerUid: string | null = null;
  if (leavingUid === crew.ownerUid) {
    ownerUid = chosenOwnerUid && remainingUids.includes(chosenOwnerUid)
      ? chosenOwnerUid
      : longestJoinedUid(remainingUids, members);
    members[ownerUid] = { ...members[ownerUid], role: "owner" };
    newOwnerUid = ownerUid;
  }

  return {
    kind: "update",
    newOwnerUid,
    update: {
      ownerUid,
      memberUids: remainingUids,
      members,
      memberCount: remainingUids.length,
      updatedAt: Timestamp.now(),
    },
  };
}

function longestJoinedUid(uids: string[], members: Record<string, CrewMember>): string {
  // Sort by join time, then by uid so the result never depends on array order.
  return [...uids].sort((a, b) =>
    members[a].joinedAt.toMillis() - members[b].joinedAt.toMillis() || a.localeCompare(b))[0];
}

export async function getCrewsForUser(tx: Transaction, uid: string): Promise<Crew[]> {
  const snapshot = await tx.get(db.collection("crews").where("memberUids", "array-contains", uid));
  return snapshot.docs.map((doc) => doc.data() as Crew);
}

export type CrewOwnerChange = { crewId: string; crewName: string; newOwnerUid: string };

/**
 * Rule: whoever ends a friendship (by removing a friend or blocking) leaves every
 * crew they share with that person, the owner included.
 *
 * Firestore transactions must read before they write, so this does all its reads
 * first and returns a function that does the writes. Call the returned function
 * after the caller's own reads, alongside its own writes.
 */
export async function prepareLeavingSharedCrews(
  tx: Transaction,
  leavingUid: string,
  otherUid: string,
): Promise<{ write: () => CrewOwnerChange[] }> {
  const crews = (await getCrewsForUser(tx, leavingUid)).filter((crew) => crew.memberUids.includes(otherUid));

  return {
    write: () => {
      const ownerChanges: CrewOwnerChange[] = [];
      for (const crew of crews) {
        // The other person is still a member, so the crew is never left empty here.
        const plan = planCrewAfterLeaving(crew, leavingUid);
        if (plan.kind !== "update") continue;
        tx.update(db.doc(`crews/${crew.crewId}`), plan.update);
        if (plan.newOwnerUid) {
          ownerChanges.push({ crewId: crew.crewId, crewName: crew.name, newOwnerUid: plan.newOwnerUid });
        }
      }
      return ownerChanges;
    },
  };
}

/** Tells a member they now own a crew. Inbox only, no push notification. */
export async function notifyNewCrewOwner(crewId: string, crewName: string, newOwnerUid: string): Promise<void> {
  // Loaded here rather than at the top: notificationService connects to Firestore as soon
  // as it loads, which breaks unit tests that import blocking or account deletion with mocks.
  const { sendInboxNotification } = await import("./notificationService.js");
  await sendInboxNotification({
    recipientUid: newOwnerUid,
    title: "You're the crew owner",
    body: `You're now the owner of ${crewName}.`,
    type: "crew_ownership_transferred",
    data: { crewId, targetUid: newOwnerUid },
  });
}

export async function notifyNewCrewOwners(changes: CrewOwnerChange[]): Promise<void> {
  await Promise.all(changes.map((change) => notifyNewCrewOwner(change.crewId, change.crewName, change.newOwnerUid)));
}

/** Pending invitations of a crew, expired or not, so they can all be closed together. */
export async function readPendingInvites(tx: Transaction, crewId: string) {
  const snapshot = await tx.get(db.collection("crewInvites")
    .where("crewId", "==", crewId)
    .where("status", "==", "pending"));
  return snapshot.docs;
}

/** Deletes a crew and cancels its pending invitations. Read the invitations first with readPendingInvites. */
export function writeCrewDeletion(
  tx: Transaction,
  crewId: string,
  pendingInvites: QueryDocumentSnapshot[],
) {
  const now = Timestamp.now();
  tx.delete(db.doc(`crews/${crewId}`));
  for (const invite of pendingInvites) tx.update(invite.ref, { status: "cancelled", updatedAt: now });
}

/** Account deletion: leaves every crew, passing ownership on, and deletes crews left empty. */
export async function removeUserFromAllCrews(uid: string): Promise<void> {
  const crews = await db.collection("crews").where("memberUids", "array-contains", uid).get();
  for (const doc of crews.docs) {
    await db.runTransaction(async (tx) => {
      const snapshot = await tx.get(doc.ref);
      const crew = snapshot.data() as Crew | undefined;
      if (!crew || !crew.memberUids.includes(uid)) return;

      const plan = planCrewAfterLeaving(crew, uid);
      if (plan.kind === "delete") {
        writeCrewDeletion(tx, crew.crewId, await readPendingInvites(tx, crew.crewId));
      } else {
        tx.update(doc.ref, plan.update);
      }
    });
  }
}
