import { z } from "zod";
import {
  CREW_DESCRIPTION_MAX_LENGTH,
  CREW_MAX_MEMBERS,
  CREW_NAME_MAX_LENGTH,
  PLEDGE_MAX_EXERCISES,
  PLEDGE_WEEKS,
} from "../types/crew.js";
import { REPORT_POST_REASONS } from "../types/social.js";
import { EXERCISE_ID_PATTERN } from "../utils/exerciseRecords.js";
import { getSharedPledgeUnits } from "../utils/pledges.js";

// Firestore document IDs: no slashes, and never "." or "..".
const uidSchema = z.string().min(1).max(128).regex(/^[^/]+$/).refine((uid) => uid !== "." && uid !== "..");
const crewIdSchema = z.string().min(1).max(128).regex(/^[A-Za-z0-9_-]+$/);

const crewNameSchema = z.string().trim().min(1).max(CREW_NAME_MAX_LENGTH);
// An empty description is stored as null.
const crewDescriptionSchema = z.string().trim().max(CREW_DESCRIPTION_MAX_LENGTH).nullish()
  .transform((value) => value || null);
// The owner takes one of the spots.
const inviteeUidsSchema = z.array(uidSchema).min(1).max(CREW_MAX_MEMBERS - 1)
  .refine((uids) => new Set(uids).size === uids.length, "Invite each friend once.");

export const createCrewRequestSchema = z.object({
  name: crewNameSchema,
  description: crewDescriptionSchema,
  inviteeUids: inviteeUidsSchema,
}).strict();

export const updateCrewRequestSchema = z.object({
  crewId: crewIdSchema,
  name: crewNameSchema,
  description: crewDescriptionSchema,
}).strict();

export const crewIdRequestSchema = z.object({ crewId: crewIdSchema }).strict();

export const inviteToCrewRequestSchema = z.object({
  crewId: crewIdSchema,
  inviteeUids: inviteeUidsSchema,
}).strict();

export const cancelCrewInviteRequestSchema = z.object({
  crewId: crewIdSchema,
  inviteeUid: uidSchema,
}).strict();

export const respondToCrewInviteRequestSchema = z.object({
  crewId: crewIdSchema,
  accept: z.boolean(),
}).strict();

export const leaveCrewRequestSchema = z.object({
  crewId: crewIdSchema,
  // The Firebase client sends a missing value as null, so accept both.
  newOwnerUid: uidSchema.nullish().transform((uid) => uid ?? undefined),
}).strict();

export const removeCrewMemberRequestSchema = z.object({
  crewId: crewIdSchema,
  memberUid: uidSchema,
}).strict();

export const nudgeCrewMemberRequestSchema = z.object({
  crewId: crewIdSchema,
  memberUid: uidSchema,
}).strict();

export const setCrewWorkoutRequestSchema = z.object({
  crewId: crewIdSchema,
  templateId: z.string().min(1).max(128).regex(/^[^/]+$/),
}).strict();

export const makePledgeRequestSchema = z.object({
  crewId: crewIdSchema,
  exercises: z.array(z.object({
    exerciseId: z.string().max(200).regex(EXERCISE_ID_PATTERN),
    name: z.string().trim().min(1).max(100),
    metricType: z.enum(["weight_reps", "weight_distance", "reps_only", "duration", "distance", "calories", "time", "completion", "other"]),
  }).strict()).min(1).max(PLEDGE_MAX_EXERCISES),
  minimum: z.object({
    amount: z.number().positive().max(100000),
    unit: z.enum(["reps", "min", "mi", "km", "m", "yd"]),
  }).strict().nullable(),
  timesPerWeek: z.number().int().min(1).max(7),
  weeks: z.number().refine((weeks) => PLEDGE_WEEKS.includes(weeks)),
}).strict().refine(({ exercises, minimum }) =>
  !minimum || getSharedPledgeUnits(exercises).includes(minimum.unit), "These exercises can't use that minimum.");

export const getWorkoutPledgesRequestSchema = z.object({
  sessionId: z.string().min(1).max(128).regex(/^[^/]+$/),
}).strict();

export const transferCrewOwnershipRequestSchema = z.object({
  crewId: crewIdSchema,
  newOwnerUid: uidSchema,
}).strict();

export const getCrewInviteOptionsRequestSchema = z.object({
  crewId: crewIdSchema.optional(),
}).strict();

export const getSharedCrewsRequestSchema = z.object({ otherUid: uidSchema }).strict();

export const reportCrewRequestSchema = z.object({
  crewId: crewIdSchema,
  reason: z.enum(REPORT_POST_REASONS),
  details: z.string().trim().max(1000).optional().default(""),
}).strict().refine((value) => value.reason !== "other" || value.details.length > 0, {
  message: "Please describe why you are reporting this crew.",
  path: ["details"],
});

export type CreateCrewRequest = z.input<typeof createCrewRequestSchema>;
export type UpdateCrewRequest = z.input<typeof updateCrewRequestSchema>;
export type CrewIdRequest = z.input<typeof crewIdRequestSchema>;
export type InviteToCrewRequest = z.input<typeof inviteToCrewRequestSchema>;
export type CancelCrewInviteRequest = z.input<typeof cancelCrewInviteRequestSchema>;
export type RespondToCrewInviteRequest = z.input<typeof respondToCrewInviteRequestSchema>;
export type LeaveCrewRequest = z.input<typeof leaveCrewRequestSchema>;
export type RemoveCrewMemberRequest = z.input<typeof removeCrewMemberRequestSchema>;
export type NudgeCrewMemberRequest = z.input<typeof nudgeCrewMemberRequestSchema>;
export type SetCrewWorkoutRequest = z.input<typeof setCrewWorkoutRequestSchema>;
export type MakePledgeRequest = z.input<typeof makePledgeRequestSchema>;
export type GetWorkoutPledgesRequest = z.input<typeof getWorkoutPledgesRequestSchema>;
export type TransferCrewOwnershipRequest = z.input<typeof transferCrewOwnershipRequestSchema>;
export type GetCrewInviteOptionsRequest = z.input<typeof getCrewInviteOptionsRequestSchema>;
export type GetSharedCrewsRequest = z.input<typeof getSharedCrewsRequestSchema>;
export type ReportCrewRequest = z.input<typeof reportCrewRequestSchema>;
