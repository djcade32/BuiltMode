import { db, functions } from "@/lib/firebase";
import type {
  CancelCrewInviteRequest,
  CreateCrewRequest,
  CrewIdRequest,
  GetCrewInviteOptionsRequest,
  GetSharedCrewsRequest,
  GetWorkoutPledgesRequest,
  InviteToCrewRequest,
  LeaveCrewRequest,
  MakePledgeRequest,
  NudgeCrewMemberRequest,
  RemoveCrewMemberRequest,
  ReportCrewRequest,
  RespondToCrewInviteRequest,
  SetCrewWorkoutRequest,
  TransferCrewOwnershipRequest,
  UpdateCrewRequest,
} from "@/packages/shared/src/schemas/crew";
import type {
  CreateCrewResponse,
  Crew,
  CrewDetails,
  CrewInvite,
  CrewInviteOptions,
  CrewProgress,
  ReportCrewResponse,
  SharedCrew,
  WorkoutPledge,
} from "@builtmode/shared";
import { collection, doc, getDoc, getDocs, query, where } from "firebase/firestore";
import { httpsCallable } from "firebase/functions";

/** A pending invitation together with the crew it is for. */
export type CrewInvitation = {
  invite: CrewInvite;
  crew: Crew;
};

/** Calls one of the crew Cloud Functions and returns its result. */
async function callCrewFunction<Request, Response>(name: string, request: Request): Promise<Response> {
  const callable = httpsCallable<Request, Response>(functions, name);
  return (await callable(request)).data;
}

/** The crews the user belongs to, sorted by name. */
export async function getMyCrews({ params }: { params: { uid: string } }): Promise<Crew[]> {
  const snapshot = await getDocs(query(collection(db, "crews"), where("memberUids", "array-contains", params.uid)));
  return snapshot.docs
    .map((document) => document.data() as Crew)
    .sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * The user's open invitations, newest first. Expired ones are left out even before the
 * daily cleanup marks them expired, and so are invitations whose crew no longer exists.
 */
export async function getCrewInvitations({ params }: { params: { uid: string } }): Promise<CrewInvitation[]> {
  const snapshot = await getDocs(query(
    collection(db, "crewInvites"),
    where("inviteeUid", "==", params.uid),
    where("status", "==", "pending"),
  ));
  const now = Date.now();
  const openInvites = snapshot.docs
    .map((document) => document.data() as CrewInvite)
    .filter((invite) => invite.expiresAt.toMillis() > now);

  const invitations = await Promise.all(openInvites.map(async (invite) => {
    const crewSnapshot = await getDoc(doc(db, "crews", invite.crewId));
    return crewSnapshot.exists() ? { invite, crew: crewSnapshot.data() as Crew } : null;
  }));

  return invitations
    .filter((invitation): invitation is CrewInvitation => invitation !== null)
    .sort((a, b) => b.invite.createdAt.toMillis() - a.invite.createdAt.toMillis());
}

/** Which of `otherUids` the user is friends with. Used by the invitation to show who's missing. */
export async function getFriendUidsAmong({ params }: { params: { uid: string; otherUids: string[] } }): Promise<string[]> {
  const others = params.otherUids.filter((otherUid) => otherUid !== params.uid);
  const snapshots = await Promise.all(others.map((otherUid) => getDoc(doc(db, "users", params.uid, "friends", otherUid))));
  return snapshots.filter((snapshot) => snapshot.exists()).map((snapshot) => snapshot.id);
}

export const createCrew = (request: CreateCrewRequest) =>
  callCrewFunction<CreateCrewRequest, CreateCrewResponse>("createCrew", request);

export const updateCrew = (request: UpdateCrewRequest) =>
  callCrewFunction<UpdateCrewRequest, boolean>("updateCrew", request);

export const deleteCrew = (crewId: string) =>
  callCrewFunction<CrewIdRequest, boolean>("deleteCrew", { crewId });

export const inviteToCrew = (request: InviteToCrewRequest) =>
  callCrewFunction<InviteToCrewRequest, boolean>("inviteToCrew", request);

export const cancelCrewInvite = (request: CancelCrewInviteRequest) =>
  callCrewFunction<CancelCrewInviteRequest, boolean>("cancelCrewInvite", request);

export const respondToCrewInvite = (request: RespondToCrewInviteRequest) =>
  callCrewFunction<RespondToCrewInviteRequest, { status: "joined" | "declined" }>("respondToCrewInvite", request);

/** Leaves a crew. Owners leaving a crew with other members name who takes over. */
export const leaveCrew = ({ crewId, newOwnerUid }: LeaveCrewRequest) =>
  callCrewFunction<LeaveCrewRequest, boolean>("leaveCrew", newOwnerUid ? { crewId, newOwnerUid } : { crewId });

export const removeCrewMember = (request: RemoveCrewMemberRequest) =>
  callCrewFunction<RemoveCrewMemberRequest, boolean>("removeCrewMember", request);

export const nudgeCrewMember = (request: NudgeCrewMemberRequest) =>
  callCrewFunction<NudgeCrewMemberRequest, void>("nudgeCrewMember", request);

/** Makes one of the owner's templates the crew's workout for the week. */
export const setCrewWorkout = (request: SetCrewWorkoutRequest) =>
  callCrewFunction<SetCrewWorkoutRequest, void>("setCrewWorkout", request);

/** Makes the crew a promise, starting next Monday. */
export const makePledge = (request: MakePledgeRequest) =>
  callCrewFunction<MakePledgeRequest, void>("makePledge", request);

/** Cancels the user's pledge to the crew, or ends it early. */
export const endPledge = (request: CrewIdRequest) => callCrewFunction<CrewIdRequest, void>("endPledge", request);

/** The user's pledges that a workout counted toward. */
export const getWorkoutPledges = ({ params }: { params: GetWorkoutPledgesRequest }) =>
  callCrewFunction<GetWorkoutPledgesRequest, WorkoutPledge[]>("getWorkoutPledges", params);

export const transferCrewOwnership = (request: TransferCrewOwnershipRequest) =>
  callCrewFunction<TransferCrewOwnershipRequest, boolean>("transferCrewOwnership", request);

export const getCrewDetails = ({ params }: { params: { crewId: string } }) =>
  callCrewFunction<CrewIdRequest, CrewDetails>("getCrewDetails", { crewId: params.crewId });

export const getCrewProgress = ({ params }: { params: { crewId: string } }) =>
  callCrewFunction<CrewIdRequest, CrewProgress>("getCrewProgress", { crewId: params.crewId });

export const getCrewInviteOptions = ({ params }: { params: GetCrewInviteOptionsRequest }) =>
  callCrewFunction<GetCrewInviteOptionsRequest, CrewInviteOptions>("getCrewInviteOptions", params);

/** Crews the user shares with `otherUid`, for the warning shown before unfriending or blocking them. */
export const getSharedCrews = (otherUid: string) =>
  callCrewFunction<GetSharedCrewsRequest, SharedCrew[]>("getSharedCrews", { otherUid });

export const reportCrew = (request: ReportCrewRequest) =>
  callCrewFunction<ReportCrewRequest, ReportCrewResponse>("reportCrew", request);

/** The uids named in a "you need to be friends with every member" error, if that's what it is. */
export function getMissingFriendshipUids(error: unknown): string[] {
  const details = (error as { details?: { missingUids?: unknown } } | null)?.details;
  return Array.isArray(details?.missingUids) ? details.missingUids : [];
}

/** The server's message for a failed crew call, or a general fallback. */
export function getCrewErrorMessage(error: unknown, fallback = "Something went wrong. Please try again."): string {
  return error instanceof Error && error.message ? error.message : fallback;
}
