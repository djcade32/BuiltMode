import type { CrewMilestoneType } from "./crew.js";
import { firestoreTimestamp } from "./firestore.js";

export type FriendRequest = {
  requestId: string;
  fromUid: string;
  toUid: string;

  fromUsername: string;
  fromDisplayName: string;
  fromAvatarUrl?: string;

  toUsername: string;
  toDisplayName: string;
  toAvatarUrl?: string;

  status: "pending" | "accepted" | "declined" | "cancelled";

  createdAt: firestoreTimestamp;
  updatedAt: firestoreTimestamp;
  respondedAt?: firestoreTimestamp | null;
};

export type FeedItemType =
  | "workout_completed"
  | "weekly_target_met"
  | "week_streak_milestone"
  | "activity_days_milestone"
  | "mode_score_milestone"
  | "crew_milestone"
  | "crew_pledge"
  | "deload_declared";

/** Crew posts are written by the crew itself, and only its members can see them. */
export const isCrewPost = (type: FeedItemType) => type === "crew_milestone" || type === "crew_pledge";

export type FeedItem = {
  feedItemId: string;

  /** Who posted it. On a crew post this is the crew's ID, because the crew itself is the author. */
  actorUid: string;
  actorUsername: string;
  actorDisplayName: string;
  actorAvatarUrl: string | null;

  type: FeedItemType;
  milestone?: { id: string; threshold: number; achievedAt: number };
  /** Only on crew milestones. */
  crewMilestoneType?: CrewMilestoneType;
  /** Only on kept pledges: the member who kept it and what they promised. */
  pledge?: { uid: string; displayName: string; sentence: string; weeksKept: number };

  visibility: "friends";

  workoutId?: string;
  workoutType: string | null;
  workoutName: string | null;
  durationSeconds: number | null;
  exerciseCount: number | null;
  totalSets: number | null;
  isPracticeWeek: boolean;
  completedAt: firestoreTimestamp;

  weekId: string;
  localDateKey: string | null;

  modeScore: number | null;
  weeklyTargetDays: number | null;
  weeklyProgress: number | null;
  currentWeekStreak: number | null;

  caption: string | null;
  photoUrl: string | null;
  respectCount?: number;

  createdAt: firestoreTimestamp;
  updatedAt: firestoreTimestamp;
};

export type Friend = {
  uid: string;
  createdAt: firestoreTimestamp;
  updatedAt: firestoreTimestamp;
};

export type FriendListItem = {
  uid: string;
  username: string;
  usernameLower: string;
  displayName: string;
  avatarUrl: string;

  modeScore: number;
  weeklyTargetDays: number;
  weeklyProgress: number;
  currentWeekStreak: number;
  bestWeekStreak: number;
  isDeloadWeek: boolean;
};

export type RelationshipStatus = "self" | "none" | "request_sent" | "request_received" | "friends";

export type SearchUserResult = {
  uid: string;

  username: string;
  usernameLower: string;
  displayName: string;
  avatarUrl: string;

  relationshipStatus: RelationshipStatus;
};

export const REPORT_POST_REASONS = ["harassment", "hate_speech", "sexual_content", "violence", "spam", "other"] as const;
export type ReportPostReason = (typeof REPORT_POST_REASONS)[number];
export type ReportPostRequest = { feedItemId: string; reason: ReportPostReason; details?: string };
export type ReportPostResponse = { reportId: string; status: "submitted" | "already_reported" };

export type BlockUserRequest = { targetUid: string };
export type BlockUserResponse = { status: "blocked" | "unblocked" };
export type BlockedUser = {
  uid: string;
  username: string | null;
  displayName: string | null;
};
