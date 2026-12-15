import { firestoreTimestamp } from "./firestore.js";

/** Business limits for Crews. The server enforces them; the app uses them for copy and counters. */
export const CREW_MAX_MEMBERS = 20; // Counts the owner and pending invitations.
export const CREW_MAX_PER_USER = 10;
export const CREW_NAME_MAX_LENGTH = 30;
export const CREW_DESCRIPTION_MAX_LENGTH = 120;
export const CREW_INVITE_EXPIRY_DAYS = 14;
export const CREW_REINVITE_COOLDOWN_DAYS = 7;

export type CrewRole = "owner" | "member";

export type CrewMember = {
  role: CrewRole;
  joinedAt: firestoreTimestamp;
};

/**
 * crews/{crewId}. Written only by Cloud Functions.
 * `memberUids` and `members` always hold the same people: the array exists so
 * Firestore can query "crews I'm in", and the map keeps each member's role and join time.
 */
export type Crew = {
  crewId: string;
  name: string;
  description: string | null;
  ownerUid: string;
  memberUids: string[];
  members: Record<string, CrewMember>;
  memberCount: number;
  createdAt: firestoreTimestamp;
  updatedAt: firestoreTimestamp;
};

export type CrewInviteStatus = "pending" | "accepted" | "declined" | "cancelled" | "expired";

/** crewInvites/{crewId}_{inviteeUid}. One document per person per crew. */
export type CrewInvite = {
  inviteId: string;
  crewId: string;
  inviterUid: string;
  inviteeUid: string;
  status: CrewInviteStatus;
  createdAt: firestoreTimestamp;
  updatedAt: firestoreTimestamp;
  expiresAt: firestoreTimestamp;
  /** Set when the invitee accepts or declines. A decline starts the re-invite wait. */
  respondedAt: firestoreTimestamp | null;
};

export type CrewMemberDetails = {
  uid: string;
  displayName: string;
  username: string;
  avatarUrl: string | null;
  role: CrewRole;
  joinedAtMs: number;
  weeklyTargetDays: number;
  activeDays: number;
  metTarget: boolean;
  isDeloadWeek: boolean;
  isPracticeWeek: boolean;
  workoutsThisWeek: number;
};

export type PendingCrewInvite = {
  uid: string;
  displayName: string;
  username: string;
  avatarUrl: string | null;
  invitedAtMs: number;
};

export type CrewDetails = {
  crewId: string;
  name: string;
  description: string | null;
  ownerUid: string;
  memberCount: number;
  /** The owner first, then everyone else alphabetically. Never sorted by progress. */
  members: CrewMemberDetails[];
  summary: {
    /** Members in an official, non-deload week. Only they count toward "met target". */
    membersCounted: number;
    membersMetTarget: number;
    activeDays: number;
    workouts: number;
  };
  pendingInviteCount: number;
  /** Names are for the owner only; everyone else gets null and sees the count. */
  pendingInvites: PendingCrewInvite[] | null;
};

export type CrewInviteOptions = {
  /** For each of your friends, the other friends of yours they are not friends with. */
  notFriendsWith: Record<string, string[]>;
  /** Members and pending invitees of the crew, so the invite list can leave them out. */
  alreadyInCrewUids: string[];
  /** Friends who can't be invited, for a reason the app doesn't show. */
  unavailableUids: string[];
};

export type SharedCrew = {
  crewId: string;
  name: string;
  isOwner: boolean;
  /** Who becomes owner if the caller leaves an owned crew. */
  nextOwnerDisplayName: string | null;
};

export type CreateCrewResponse = { crewId: string };
export type ReportCrewResponse = { reportId: string; status: "submitted" | "already_reported" };
