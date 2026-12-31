import { z } from "zod";
import { getAge, isValidBirthday, MINIMUM_AGE } from "../utils/birthday.js";
import { firestoreTimestampSchema, firestoreTimestampV2Schema } from "./firestore.js";

export const WeeklyAdherenceWeekSchema = z.object({
  weekId: z.string(),
  completedDays: z.number().int().nonnegative(),
  targetDays: z.number().int().nonnegative(),
  adherenceRate: z.number().nonnegative(),
});

export const WeeklyAdherenceResultSchema = z.object({
  adherenceRate: z.number().nonnegative(),
  completedDays: z.number().int().nonnegative(),
  targetDays: z.number().int().nonnegative(),
  weeksIncluded: z.number().int().nonnegative(),
  weeks: z.array(WeeklyAdherenceWeekSchema),
});

export const goalSchema = z.union([
  z.literal("BUILD MUSCLE"),
  z.literal("CUT BODY FAT"),
  z.literal("INCREASE STRENGTH"),
  z.literal("IMPROVE CONDITIONING"),
  z.literal("GENERAL DISCIPLINE"),
]);

export const streakStatusSchema = z.union([z.literal("active"), z.literal("inactive")]);

export const officialWeekSchema = z.union([z.literal("practice"), z.literal("official")]);

export const genderSchema = z.union([z.literal("MALE"), z.literal("FEMALE")]);

// Gender is optional so profiles created before it was collected still validate.
const metricsObjectSchema = z.object({
  gender: genderSchema.optional(),
  height: z.number().nonnegative().max(131), // in inches
  weight: z.number().nonnegative().max(1000),
  bodyFatPercentage: z.number().nonnegative().max(100),
  system: z.union([z.literal("IMPERIAL"), z.literal("METRIC")]),
});

export const metricsSchema = metricsObjectSchema.optional();

export const weeklyTargetDaysSchema = z.union([
  z.literal(2),
  z.literal(3),
  z.literal(4),
  z.literal(5),
  z.literal(6),
  z.literal(7),
]);

// Keep MVP timezone validation simple.
// Later you can tighten this if needed.
export const homeTimezoneSchema = z.string().min(1).max(100);

export const usernameSchema = z
  .string()
  .trim()
  .min(3)
  .max(20)
  .regex(/^[a-zA-Z0-9._]+$/, {
    message: "Username can only contain letters, numbers, dots, and underscores.",
  });

export const usernameLowerSchema = z
  .string()
  .trim()
  .min(3)
  .max(20)
  .regex(/^[a-z0-9._]+$/, {
    message: "usernameLower must be normalized lowercase.",
  });

export const displayNameSchema = z.string().trim().min(1).max(40);

export const avatarUrlSchema = z.string().url().max(500).optional().nullable();

// Uses the latest date anywhere on Earth (UTC+14), so a birthday that is today for the user always passes.
const latestLocalDate = () => new Date(Date.now() + 14 * 60 * 60 * 1000).toISOString().slice(0, 10);

export const birthdaySchema = z
  .string()
  .refine((birthday) => isValidBirthday(birthday) && getAge(birthday, latestLocalDate()) >= MINIMUM_AGE, {
    message: `Enter a valid date. You must be ${MINIMUM_AGE} or older.`,
  });

export const createUserProfileRequestSchema = z.object({
  birthday: birthdaySchema.optional(),
  automaticallyShareMilestones: z.boolean().optional(),
  username: usernameSchema,
  goal: goalSchema,
  metrics: metricsSchema,
  displayName: displayNameSchema,
  avatarUrl: avatarUrlSchema,
  homeTimezone: homeTimezoneSchema,
  weeklyTargetDays: weeklyTargetDaysSchema,
  // The friend whose invite link brought this user to BuiltMode, if any.
  invitedByUid: z.string().min(1).max(128).optional(),
});

export const createUserProfileResponseSchema = z.object({
  uid: z.string().min(1),
  username: usernameSchema,
  goal: goalSchema,
  metrics: metricsSchema,
  displayName: displayNameSchema,
  avatarUrl: avatarUrlSchema,
  homeTimezone: homeTimezoneSchema,
  officialStartWeekId: z.string().min(1),
  officialStartAt: z.union([firestoreTimestampSchema, firestoreTimestampV2Schema]),
  officialWeekStatus: officialWeekSchema,
  currentWeekId: z.string().min(1),
  weeklyTargetDays: weeklyTargetDaysSchema,
  pendingWeeklyTargetDays: weeklyTargetDaysSchema.nullable().optional(),
  pendingWeeklyTargetStartsAt: z
    .union([firestoreTimestampSchema, firestoreTimestampV2Schema])
    .nullable()
    .optional(),
  pendingDeloadWeekStartsAt: z.union([firestoreTimestampSchema, firestoreTimestampV2Schema]).nullable().optional(),
  lastDeloadWeekStartedAt: z.union([firestoreTimestampSchema, firestoreTimestampV2Schema]).nullable().optional(),
  isPracticeWeek: z.boolean(),
});

export const updateProfileRequestSchema = z.object({
  displayName: displayNameSchema.optional(),
  avatarUrl: avatarUrlSchema,
});

export const updateProfileResponseSchema = z.object({
  uid: z.string().min(1),
  displayName: displayNameSchema,
  avatarUrl: avatarUrlSchema,
});

export const updateWeeklyTargetRequestSchema = z.object({
  weeklyTargetDays: weeklyTargetDaysSchema,
});

export const updateWeeklyTargetResponseSchema = z.object({
  weeklyTargetDays: weeklyTargetDaysSchema,
  effectiveWeekId: z.string().min(1),
});

export const updateMetricsRequestSchema = z.object({
  metrics: metricsObjectSchema.extend({ gender: genderSchema }),
});

// null removes the saved birthday.
export const updateBirthdayRequestSchema = z.object({ birthday: birthdaySchema.nullable() });

export const updateWeeklyPlanReminderRequestSchema = z.object({ enabled: z.boolean() });
export const updateWeeklyTargetReminderRequestSchema = z.object({ enabled: z.boolean() });
export const updateCrewRecapRequestSchema = z.object({ enabled: z.boolean() });

export const updateHomeTimezoneRequestSchema = z.object({
  homeTimezone: homeTimezoneSchema,
});

export const updateHomeTimezoneResponseSchema = z.object({
  homeTimezone: homeTimezoneSchema,
  effectiveWeekId: z.string().min(1).nullable(),
  effectiveAt: z.number().nullable(),
});

export const userStatsSchema = z.object({
  currentWeekStreak: z.number().nonnegative(),
  bestWeekStreak: z.number().nonnegative(),
  last30DayWeeklyAdherenceRate: z.preprocess((val) => {
    if (typeof val === "number") {
      return { adherenceRate: val, completedDays: 0, targetDays: 0, weeksIncluded: 0, weeks: [] };
    }
    return val;
  }, WeeklyAdherenceResultSchema),
  activity30DayRate: z.number().nonnegative(),
  totalWorkoutsLogged: z.number().nonnegative(),
  totalTargetsMet: z.number().nonnegative(),
  modeScore: z.number().nullable(),
  weeklyTargetDays: z.number().nonnegative(),
  updatedAt: firestoreTimestampSchema,
});

export const userWeekAggregateSchema = {
  uid: z.string().min(1),
  weekId: z.string().min(1),
  isOfficialWeek: z.boolean(),
  weeklyTargetDays: weeklyTargetDaysSchema,
  activeDaysThisWeek: z.number().nonnegative(),
  metTargetThisWeek: z.boolean(),
  streakWeeks: z.number().nonnegative(),
  streakStatus: streakStatusSchema,
  isDeloadWeek: z.boolean(),
  modeScore: z.number().nonnegative().nullable(),
  scoreVersion: z.number().nonnegative(),
  updatedAt: firestoreTimestampSchema,
};

export const userMonthAggregateSchema = z.object({
  uid: z.string().min(1),
  monthId: z.string().min(1),
  totalWorkouts: z.number().nonnegative(),
  activeDaysCount: z.number().nonnegative(),
  workoutCountByDate: z.record(z.string(), z.number()),
  createdAt: firestoreTimestampSchema,
  updatedAt: firestoreTimestampSchema,
});

export type WeeklyTargetDays = z.infer<typeof weeklyTargetDaysSchema>;
export type Goal = z.infer<typeof goalSchema>;
export type OfficialWeek = z.infer<typeof officialWeekSchema>;
export type Gender = z.infer<typeof genderSchema>;
export type Metrics = z.infer<typeof metricsSchema>;
export type UpdateMetricsRequest = z.infer<typeof updateMetricsRequestSchema>;
export type HomeTimezone = z.infer<typeof homeTimezoneSchema>;
export type CreateUserProfileRequest = z.infer<typeof createUserProfileRequestSchema>;
export type CreateUserProfileResponse = z.infer<typeof createUserProfileResponseSchema>;
export type UpdateProfileRequest = z.infer<typeof updateProfileRequestSchema>;
export type UpdateProfileResponse = z.infer<typeof updateProfileResponseSchema>;
export type UpdateWeeklyTargetRequest = z.infer<typeof updateWeeklyTargetRequestSchema>;
export type UpdateWeeklyTargetResponse = z.infer<typeof updateWeeklyTargetResponseSchema>;
export type UpdateHomeTimezoneRequest = z.infer<typeof updateHomeTimezoneRequestSchema>;
export type UpdateHomeTimezoneResponse = z.infer<typeof updateHomeTimezoneResponseSchema>;
export type UserStats = z.infer<typeof userStatsSchema>;
export type UserWeekAggregate = z.infer<typeof userWeekAggregateSchema>;
export type UserMonthAggregate = z.infer<typeof userMonthAggregateSchema>;
export type WeeklyAdherenceResult = z.infer<typeof WeeklyAdherenceResultSchema>;
