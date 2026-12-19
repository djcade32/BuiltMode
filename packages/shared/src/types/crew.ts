import { firestoreTimestamp } from "./firestore.js";
import type { DistanceUnit, Exercise, WorkoutType } from "./workout.js";

/** Business limits for Crews. The server enforces them; the app uses them for copy and counters. */
export const CREW_MAX_MEMBERS = 20; // Counts the owner and pending invitations.
export const CREW_MAX_PER_USER = 10;
export const CREW_NAME_MAX_LENGTH = 30;
export const CREW_DESCRIPTION_MAX_LENGTH = 120;
export const CREW_INVITE_EXPIRY_DAYS = 14;
export const CREW_REINVITE_COOLDOWN_DAYS = 7;
export const PLEDGE_MAX_EXERCISES = 5;
export const PLEDGE_WEEKS = [2, 4, 6, 8];

export type CrewRole = "owner" | "member";

/**
 * Consecutive finished weeks in which every counted member met their target.
 * Weeks with fewer than two counted members (the rest on a deload or practice week) pause it.
 */
export type CrewStreak = {
  currentWeeks: number;
  bestWeeks: number;
  /** The last finished week that changed or paused the streak. */
  lastWeekId: string;
};

/** The numbers each crew milestone is awarded at. */
export const CREW_MILESTONE_THRESHOLDS = {
  crew_streak: [4, 12, 26, 52],
  full_weeks: [10, 25, 50, 100],
  targets_met: [25, 50, 100, 250, 500, 1000],
} as const;

export type CrewMilestoneType = keyof typeof CREW_MILESTONE_THRESHOLDS;

export type CrewMilestone = {
  type: CrewMilestoneType;
  threshold: number;
  /** The finished week that earned it. */
  weekId: string;
  earnedAtMs: number;
};

/** The crew's lifetime totals and everything it has earned. The streak itself lives in `CrewStreak`. */
export type CrewMilestones = {
  /** Every full week, even with gaps between them. */
  fullWeeks: number;
  /** Every weekly target a member has met. People who leave still count. */
  targetsMet: number;
  /** Oldest first. */
  earned: CrewMilestone[];
};

/** A milestone's name, such as "10 Full Weeks". The app and notifications share it. */
export function getCrewMilestoneTitle({ type, threshold }: Pick<CrewMilestone, "type" | "threshold">): string {
  switch (type) {
    case "crew_streak":
      return `${threshold}-Week Crew Streak`;
    case "full_weeks":
      return `${threshold} Full Weeks`;
    case "targets_met":
      return `${threshold} Targets Met`;
  }
}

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
  /** Missing until the crew's first weekly recap. */
  streak?: CrewStreak;
  /** Missing until the first weekly recap after crew milestones were released. */
  milestones?: CrewMilestones;
  createdAt: firestoreTimestamp;
  updatedAt: firestoreTimestamp;
};

/** crewNudges/{nudgerUid}_{memberUid}_{weekId}: one nudge per person per member per week. */
export type CrewNudge = {
  nudgerUid: string;
  memberUid: string;
  /** The member's week, in their own home timezone. */
  weekId: string;
  crewId: string;
  createdAt: firestoreTimestamp;
};

export type CrewWorkoutCompletion = {
  uid: string;
  /** The member's own saved workout. */
  sessionId: string;
  completedAtMs: number;
};

/**
 * crews/{crewId}/workouts/{weekId}. The workout the owner picked for the week, written only by
 * Cloud Functions. It's a copy of their template, so later template changes don't affect it.
 */
export type CrewWorkoutDoc = {
  crewId: string;
  weekId: string;
  /** New for every pick, so a workout started before a change isn't counted for the new one. */
  pickId: string;
  pickedByUid: string;
  name: string;
  workoutType: WorkoutType;
  /** Weights and notes are left out. */
  exercises: Exercise[];
  completions: Record<string, CrewWorkoutCompletion>;
  pickedAt: firestoreTimestamp;
};

export type CrewWorkout = Pick<
  CrewWorkoutDoc,
  "weekId" | "pickId" | "pickedByUid" | "name" | "workoutType" | "exercises"
> & {
  /** Current members who finished it, first to last. */
  completions: CrewWorkoutCompletion[];
  /** True once anyone has finished it. The owner can't change it after that. */
  isLocked: boolean;
};

export type PledgeUnit = DistanceUnit | "reps" | "min";

/** An exercise that counts toward a pledge. */
export type PledgeExercise = Pick<Exercise, "name" | "metricType"> & { exerciseId: string };

/** What the member promised. It never changes once the pledge is made. */
export type PledgeTerms = {
  /** Doing any one of these counts. */
  exercises: PledgeExercise[];
  /** The least that counts, added up across one workout. Null when any amount counts. */
  minimum: { amount: number; unit: PledgeUnit } | null;
  /** Counted once per day, and never more than the member's weekly target. */
  timesPerWeek: number;
  weeks: number;
};

/** crewPledges/{pledgeId}. Written only by Cloud Functions, and deleted if the member ends it early. */
export type CrewPledgeDoc = PledgeTerms & {
  pledgeId: string;
  crewId: string;
  uid: string;
  /** The Monday the pledge starts. */
  startWeekId: string;
  /** The days that counted, by week. */
  days: Record<string, string[]>;
  /** The last of the member's weeks to close, or null until the first one does. */
  closedThroughWeekId: string | null;
  deloadWeekIds: string[];
  createdAt: firestoreTimestamp;
  finishedAt: firestoreTimestamp | null;
};

/** A pledge and its progress, as the app shows it. */
export type CrewPledge = PledgeTerms & {
  pledgeId: string;
  uid: string;
  startWeekId: string;
  /** Which of its weeks the member is in, starting at 1. 0 means it hasn't started. */
  weekNumber: number;
  daysThisWeek: number;
  /** Finished weeks, leaving out deload weeks the member didn't keep. */
  weeksCounted: number;
  weeksKept: number;
  isFinished: boolean;
};

/** A pledge the workout counted toward, with that day included. */
export type WorkoutPledge = {
  crewName: string;
  pledge: CrewPledge;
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
  /** The member's current Mode Score, or null while they're in their practice week and unranked. */
  modeScore: number | null;
  streakWeeks: number;
  /** Whether the viewer can nudge this member right now. Always false on the viewer's own row. */
  canNudge: boolean;
  /** Whether the viewer already nudged this member during the member's current week. */
  nudgedByMe: boolean;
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
    streakWeeks: number;
    bestStreakWeeks: number;
  };
  milestones: CrewMilestones;
  pendingInviteCount: number;
  /** Names are for the owner only; everyone else gets null and sees the count. */
  pendingInvites: PendingCrewInvite[] | null;
  /** The crew's workout for the viewer's current week, or null when none was picked. */
  crewWorkout: CrewWorkout | null;
  /** Active pledges, and ones finished in the past 30 days. */
  pledges: CrewPledge[];
  /** The most recent recap from the past 7 days, or null. */
  lastWeekRecap: CrewWeeklyRecap | null;
};

/** One member's finished week, as stored in a recap. Names are looked up when the recap is read. */
export type CrewRecapMemberWeek = {
  uid: string;
  weeklyTargetDays: number;
  activeDays: number;
  metTarget: boolean;
  isDeloadWeek: boolean;
  /** No official week yet, so the member is getting started and isn't counted. */
  isPracticeWeek: boolean;
  streakWeeks: number;
};

/** crews/{crewId}/recaps/{weekId}. Written once by Cloud Functions after every member's week has closed. */
export type CrewRecapDoc = {
  crewId: string;
  /** The Monday the week started, the same week ID each member's week uses. */
  weekId: string;
  members: CrewRecapMemberWeek[];
  builtAt: firestoreTimestamp;
};

export type CrewRecapMember = CrewRecapMemberWeek & { displayName: string };

export type CrewRecapSummary = {
  /** Members in an official, non-deload week. Only they count toward "met target". */
  membersCounted: number;
  membersMetTarget: number;
};

/** One person can't carry a crew, so a week needs two counted members to affect the streak or full weeks. */
export const isCrewWeekCounted = (summary: CrewRecapSummary) => summary.membersCounted >= 2;

/** A week when every counted member met their target. */
export const isFullCrewWeek = (summary: CrewRecapSummary) =>
  isCrewWeekCounted(summary) && summary.membersMetTarget === summary.membersCounted;

/** Last week's recap as the crew screen shows it. */
export type CrewWeeklyRecap = {
  weekId: string;
  /** The owner first, then everyone else alphabetically. Never sorted by progress. */
  members: CrewRecapMember[];
  summary: CrewRecapSummary;
  /** The week before, for "up from" or "down from". Null when there is no earlier recap. */
  previousSummary: CrewRecapSummary | null;
  /** How many of `members` finished that week's crew workout, or null when none was picked. */
  crewWorkout: { name: string; finishedCount: number } | null;
};

/** How one member's finished week went. Practice and deload weeks don't count toward "met target". */
export type CrewWeekStatus = "met" | "missed" | "deload" | "practice";

export type CrewProgressWeek = {
  /** The Monday the week started. */
  weekId: string;
  /** Includes people who have since left, so the crew's history doesn't change when someone leaves. */
  summary: CrewRecapSummary;
  /** Current members only. Someone who joined after the week has no entry. */
  statuses: Record<string, CrewWeekStatus>;
};

/** The crew's history, read from its weekly recaps. */
export type CrewProgress = {
  name: string;
  /** The owner first, then everyone else alphabetically. Never sorted by progress. */
  members: { uid: string; displayName: string }[];
  /** Finished weeks only, oldest first. */
  weeks: CrewProgressWeek[];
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
