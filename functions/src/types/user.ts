import { firestoreTimestampV2 } from "@builtmode/shared/types/firestore";
import { Goal, Metrics } from "@builtmode/shared/types/user";
import { Timestamp } from "firebase-admin/firestore";

export type WeeklyTargetDays = 2 | 3 | 4 | 5 | 6 | 7;
export type OfficialWeekStatus = "practice" | "official";

export type UserDoc = {
  uid: string;

  // Identity
  username: string;
  usernameLower: string;
  displayName: string;
  avatarUrl?: string;
  goal: Goal;
  /** Calendar date like "1995-06-14". Private to the user, and missing if they skipped it. */
  birthday?: string;
  metrics?: Metrics | null;
  /** The user whose invite link brought this person to BuiltMode. Missing if they came another way. */
  invitedByUid?: string;

  // Time & eligibility
  homeTimezone: string;
  pendingHomeTimezone?: string | null;
  pendingHomeTimezoneWeekId?: string | null;
  pendingHomeTimezoneStartsAt?: Timestamp | null;
  officialStartWeekId: string;
  weeklyTargetDays: WeeklyTargetDays;
  pendingWeeklyTargetDays?: WeeklyTargetDays | null;
  pendingWeeklyTargetStartsAt?: Timestamp | null;
  pendingDeloadWeekStartsAt?: Timestamp | null;
  lastDeloadWeekStartedAt?: Timestamp | null;
  deloadWeekEndsAt?: Timestamp | null;
  officialStartAt: Timestamp | firestoreTimestampV2;
  officialWeekStatus: OfficialWeekStatus;
  officialStartedAt: Timestamp | null;
  currentWeekId: string;
  lastEnsuredWeekId: string | null;
  /** The upcoming week this user was last reminded to plan. Prevents repeat reminders. */
  lastPlanReminderWeekId?: string;
  /** Sunday reminder to plan the week. Missing means on. */
  weeklyPlanReminderEnabled?: boolean;
  /** The week this user was last reminded about their target. Prevents repeat reminders. */
  lastTargetReminderWeekId?: string;
  /** Saturday reminder when the weekly target is still within reach. Missing means on. */
  weeklyTargetReminderEnabled?: boolean;
  crewRecapEnabled?: boolean;
  /** The latest year this user was told their recap is ready. Prevents repeat notifications. */
  yearRecapNotifiedYear?: number;

  // Meta
  createdAt: Timestamp;
  updatedAt: Timestamp;
  homeTimezoneSetAt: Timestamp;
  homeTimezoneUpdatedAt?: Timestamp;
};

export type UsernameIndexDoc = {
  uid: string;
  createdAt: Timestamp;
};

export type FriendDoc = {
  uid: string;
  friendUid: string;
  status: "pending" | "accepted" | "blocked";
  createdAt: Timestamp;
  updatedAt: Timestamp;
};

export type PendingTimezoneChange = {
  uid: string;
  nextHomeTimezone: string;
  effectiveWeekId: string;
  requestedAt: Timestamp;
};

export type PendingWeeklyTargetChange = {
  uid: string;
  nextWeeklyTargetDays: WeeklyTargetDays;
  effectiveWeekId: string;
  requestedAt: Timestamp;
};
