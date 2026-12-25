import { z } from "zod";
import { EXERCISE_ID_PATTERN } from "../utils/exerciseRecords.js";

// The descriptions are written for the AI assistant that fills in these fields.
// Strict objects reject misspelled fields instead of silently dropping them.

export const listWorkoutsRequestSchema = z.object({
  limit: z.number().int().min(1).max(20).default(5),
  completedBefore: z.iso.datetime().optional()
    .describe("Only workouts completed before this time. To see older workouts, use the last result's completedAt."),
}).strict();

export const getExerciseProgressRequestSchema = z.object({
  exerciseId: z.string().max(200).regex(EXERCISE_ID_PATTERN).describe("An exerciseId returned by the exercise search."),
  sessions: z.number().int().min(1).max(10).default(5).describe("How many recent sessions to return."),
}).strict();

export const getWeeklyProgressRequestSchema = z.object({
  weeks: z.number().int().min(1).max(12).default(4).describe("How many weeks to return, including the current one."),
}).strict();

export const listTemplatesRequestSchema = z.object({}).strict();
