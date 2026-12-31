import { z } from "zod";
import type { MuscleGroup } from "../utils/exerciseCatalog.js";

export const MAX_MAIN_MUSCLES = 3;

// Repeats MUSCLE_GROUPS because the app can only import types from another shared file here.
const muscleGroupSchema = z.enum([
  "chest", "back", "shoulders", "biceps", "triceps", "forearms", "core", "glutes", "quads", "hamstrings", "calves",
] satisfies MuscleGroup[]);

const exerciseDefinitionSchema = z.object({
  name: z.string().trim().min(1).max(100).transform((name) => name.replace(/\s+/g, " ")),
  type: z.enum(["strength", "conditioning", "cardio", "recovery"]),
  metricType: z.enum(["weight_reps", "weight_distance", "reps_only", "duration", "distance", "completion"]),
  /** Missing until the user picks some. When saving, leaving it out keeps the current muscles. */
  mainMuscles: z.array(muscleGroupSchema).max(MAX_MAIN_MUSCLES)
    .refine((muscles) => new Set(muscles).size === muscles.length, "Pick each muscle once.")
    .optional(),
});

export const saveCustomExerciseRequestSchema = exerciseDefinitionSchema.strict();
export const customExerciseSchema = exerciseDefinitionSchema.extend({ id: z.string().min(1) });
export type SaveCustomExerciseRequest = z.infer<typeof saveCustomExerciseRequestSchema>;
export type CustomExercise = z.infer<typeof customExerciseSchema>;

export const deleteCustomExerciseRequestSchema = z.object({
  id: z.string().regex(/^[a-f0-9]{64}$/),
}).strict();
export type DeleteCustomExerciseRequest = z.infer<typeof deleteCustomExerciseRequestSchema>;
