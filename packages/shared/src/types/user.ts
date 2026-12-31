import { firestoreTimestamp, firestoreTimestampV2 } from "./firestore.js";
import { WeeklyAdherenceResult } from "./workout.js";

export type Goal =
  | "BUILD MUSCLE"
  | "CUT BODY FAT"
  | "INCREASE STRENGTH"
  | "IMPROVE CONDITIONING"
  | "GENERAL DISCIPLINE";

export type Gender = "MALE" | "FEMALE";

export type Metrics = {
  gender?: Gender;
  height: number; // in inches
  weight: number;
  bodyFatPercentage: number;
  system: "IMPERIAL" | "METRIC";
};

export type OfficialWeekStatus = "practice" | "official";

export type HomeTimezone = string;

export type WeeklyTargetDays = 2 | 3 | 4 | 5 | 6 | 7;

export type User = {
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

  // Discipline / eligibility
  homeTimezone: HomeTimezone;
  pendingHomeTimezone?: string | null;
  pendingHomeTimezoneWeekId?: string | null;
  pendingHomeTimezoneStartsAt?: firestoreTimestamp | firestoreTimestampV2 | null;
  officialStartWeekId: string;
  currentWeekId: string;
  officialWeekStatus: OfficialWeekStatus;
  officialStartAt: firestoreTimestamp;
  weeklyTargetDays: WeeklyTargetDays;
  pendingWeeklyTargetDays?: WeeklyTargetDays | null;
  pendingWeeklyTargetStartsAt?: firestoreTimestamp | firestoreTimestampV2 | null;
  pendingDeloadWeekStartsAt?: firestoreTimestamp | firestoreTimestampV2 | null;
  lastDeloadWeekStartedAt?: firestoreTimestamp | firestoreTimestampV2 | null;

  // Preferences
  /** Sunday reminder to plan the week. Missing means on. */
  weeklyPlanReminderEnabled?: boolean;
  /** Saturday reminder when the weekly target is still within reach. Missing means on. */
  weeklyTargetReminderEnabled?: boolean;
  crewRecapEnabled?: boolean;

  // Meta
  createdAt: firestoreTimestamp;
  homeTimezoneSetAt: firestoreTimestamp;
  homeTimezoneUpdatedAt?: firestoreTimestamp;
  updatedAt: firestoreTimestamp;
};

export type UserWeekAggregate = {
  uid: string;
  weekId: string;
  isOfficialWeek: boolean;
  weeklyTargetDays: number;
  activeDaysThisWeek: number;
  metTargetThisWeek: boolean;
  streakWeeks: number;
  streakStatus: "inactive" | "active";
  isDeloadWeek: boolean;
  modeScore: number | null;
  scoreVersion: number;
  updatedAt: firestoreTimestamp;
};

export type UserStats = {
  currentWeekStreak: number;
  bestWeekStreak: number;
  last30DayWeeklyAdherenceRate: WeeklyAdherenceResult;
  activity30DayRate: number; // Percentage
  totalWorkoutsLogged: number;
  totalTargetsMet: number;
  modeScore: number | null;
  weeklyTargetDays: number;
  updatedAt: firestoreTimestamp;
};

export type UserMonthAggregate = {
  uid: string;
  monthId: string; // "2026-05"
  totalWorkouts: number;
  activeDaysCount: number;
  workoutCountByDate: Record<string, number>; // localDateKey -> workout count
  createdAt: firestoreTimestamp;
  updatedAt: firestoreTimestamp;
};

export type CreateUserProfileRequest = {
  birthday?: string;
  automaticallyShareMilestones?: boolean;
  username: string;
  goal: Goal;
  metrics?: Metrics;
  weeklyTargetDays: WeeklyTargetDays;
  avatarUrl?: string;
  homeTimezone: HomeTimezone;
  displayName: string;
  invitedByUid?: string;
};

export type CreateUserProfileResponse = {
  uid: string;
  username: string;
  goal: Goal;
  metrics?: Metrics | null;
  displayName: string;
  avatarUrl?: string;
  homeTimezone: HomeTimezone;
  officialStartWeekId: string;
  officialStartAt: firestoreTimestamp;
  officialWeekStatus: OfficialWeekStatus;
  currentWeekId: string;
  weeklyTargetDays: WeeklyTargetDays;
  pendingWeeklyTargetDays?: WeeklyTargetDays | null;
  pendingWeeklyTargetStartsAt?: firestoreTimestamp | firestoreTimestampV2 | null;
  pendingDeloadWeekStartsAt?: firestoreTimestamp | firestoreTimestampV2 | null;
  lastDeloadWeekStartedAt?: firestoreTimestamp | firestoreTimestampV2 | null;
  isPracticeWeek: boolean;
};

export type UpdateProfileRequest = {
  displayName?: string;
  avatarUrl?: string;
};

export type UpdateProfileResponse = {
  uid: string;
  displayName: string;
  avatarUrl?: string;
};

export type UpdateWeeklyTargetRequest = {
  weeklyTargetDays: WeeklyTargetDays;
};

export type UpdateWeeklyTargetResponse = {
  weeklyTargetDays: WeeklyTargetDays;
  effectiveWeekId: string;
};

export type UpdateHomeTimezoneRequest = {
  homeTimezone: HomeTimezone;
};

export type UpdateHomeTimezoneResponse = {
  homeTimezone: HomeTimezone;
  effectiveWeekId: string | null;
  effectiveAt: number | null;
};

export type PublicProfile = {
  uid: string;
  username: string;
  displayName?: string;
  avatarUrl: string | null;
  avatarVersion: number;
  avatarUpdatedAt?: firestoreTimestamp;
};
