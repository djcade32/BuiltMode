import { z } from "zod";
import { workoutExercisesSchema, workoutTypeSchema } from "./workout.js";

export const saveAsTemplateRequestSchema = z.object({
  overwriteTemplateId: z.string().trim().min(1).max(1500).regex(/^[^/]+$/).optional(),
  id: z.string().min(1),
  workoutType: workoutTypeSchema.optional(),
  notes: z.string().trim().max(1000).optional(),
  exercises: workoutExercisesSchema,
  name: z.string().trim().max(100),
});

export const saveAsTemplateResponseSchema = z.object({
  id: z.string().min(1),
  workoutType: workoutTypeSchema.optional(),
  notes: z.string().trim().max(1000).optional(),
  exercises: workoutExercisesSchema,
  name: z.string().trim().max(100),
});

export const setTemplateDaysRequestSchema = z.object({
  id: z.string().trim().min(1).max(1500).regex(/^[^/]+$/),
  weekdays: z.array(z.number().int().min(1).max(7)).max(7),
});

export type SaveAsTemplateRequest = z.infer<typeof saveAsTemplateRequestSchema>;
export type SaveAsTemplateResponse = z.infer<typeof saveAsTemplateResponseSchema>;
