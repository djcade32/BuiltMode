import { z } from "zod";

export const STREAK_MILESTONES = [4, 12, 26, 52] as const;
export const ACTIVITY_DAY_MILESTONES = [10, 25, 50, 100, 250, 500, 1000] as const;
export const MODE_SCORE_MILESTONES = [75, 90, 100] as const;
export const MILESTONE_NOTICE_MS = 7 * 24 * 60 * 60 * 1000;
export const milestoneRequestSchema = z.object({
  id: z.string().regex(/^(streak_[a-f0-9]{64}_(4|12|26|52)|activity_days_(10|25|50|100|250|500|1000)|mode_score_(75|90|100))$/),
}).strict();

// Milliseconds keep this contract identical for Firestore reads and callable responses.
const milestoneBaseSchema = z.object({
  id: milestoneRequestSchema.shape.id,
  weekId: z.string(),
  workoutSessionId: z.string().min(1).optional(),
  earnedVia: z.enum(["workout", "week_finalization"]).optional(),
  achievedAt: z.number(),
  expiresAt: z.number(),
  dismissedAt: z.number().nullable(),
  sharedAt: z.number().nullable(),
  sharedVia: z.enum(["manual", "automatic"]).nullable().optional(),
  feedItemId: z.string().nullable(),
});
export const milestoneSchema = z.discriminatedUnion("type", [
  milestoneBaseSchema.extend({
    type: z.literal("mode_score_milestone"),
    threshold: z.union([z.literal(75), z.literal(90), z.literal(100)]),
    scoreVersion: z.number().int().positive(),
    score: z.number().min(0).max(100),
  }),
  milestoneBaseSchema.extend({
    type: z.literal("week_streak_milestone"),
    threshold: z.union([z.literal(4), z.literal(12), z.literal(26), z.literal(52)]),
    streakId: z.string(),
  }),
  milestoneBaseSchema.extend({
    type: z.literal("activity_days_milestone"),
    threshold: z.union([z.literal(10), z.literal(25), z.literal(50), z.literal(100), z.literal(250), z.literal(500), z.literal(1000)]),
  }),
]);
export type Milestone = z.infer<typeof milestoneSchema>;

export const milestoneSharingPreferenceSchema = z.object({
  enabled: z.boolean(),
  enabledAt: z.number().nullable(),
});
export const updateMilestoneSharingRequestSchema = z.object({ enabled: z.boolean() }).strict();
export type MilestoneSharingPreference = z.infer<typeof milestoneSharingPreferenceSchema>;
