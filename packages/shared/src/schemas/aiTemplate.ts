import { z } from "zod";
import { exerciseTypeSchema, weightUnitSchema, distanceUnitSchema, workoutTypeSchema } from "./workout.js";

const MAX_EXERCISES = 30;
const MAX_SETS_PER_EXERCISE = 20;

// The descriptions are written for the AI assistant that fills in these fields.
// Strict objects reject misspelled fields instead of silently dropping them.

const aiTemplateSetSchema = z.object({
  reps: z.number().int().positive().max(1000).optional(),
  weight: z.number().positive().max(5000).optional().describe("Target weight, in the exercise's weightUnit."),
  durationSec: z.number().int().positive().max(86_400).optional(),
  distance: z.number().positive().max(1_000_000).optional().describe("Target distance, in the exercise's distanceUnit."),
}).strict();

const aiTemplateExerciseSchema = z.object({
  exerciseId: z.string().min(1).max(200).describe("An exerciseId returned by the exercise search."),
  metricType: z.enum(["weight_reps", "weight_distance", "reps_only", "duration", "distance"]).optional()
    .describe("One of the exercise's metricTypes. Defaults to its defaultMetricType."),
  weightUnit: weightUnitSchema.optional().describe("Defaults to lbs."),
  distanceUnit: distanceUnitSchema.optional().describe("Defaults to mi, or yd when the exercise also uses weight."),
  restSeconds: z.number().int().positive().max(3600).optional().describe("Rest between sets."),
  notes: z.string().trim().max(500).optional(),
  sets: z.array(aiTemplateSetSchema).min(1).max(MAX_SETS_PER_EXERCISE)
    .describe("One entry per set. Leave out weight when the user has not given one."),
}).strict();

export const createAiTemplateRequestSchema = z.object({
  name: z.string().trim().min(1).max(100),
  workoutType: workoutTypeSchema,
  notes: z.string().trim().max(1000).optional(),
  exercises: z.array(aiTemplateExerciseSchema).min(1).max(MAX_EXERCISES).describe("In the order they are performed."),
}).strict();

export const searchExercisesRequestSchema = z.object({
  query: z.string().trim().min(1).max(100).describe("All or part of an exercise name, such as \"bench press\"."),
  type: exerciseTypeSchema.optional(),
}).strict();

export type AiTemplateSet = z.infer<typeof aiTemplateSetSchema>;
export type AiTemplateExercise = z.infer<typeof aiTemplateExerciseSchema>;
