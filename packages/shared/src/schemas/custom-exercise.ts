import { z } from "zod";

const exerciseDefinitionSchema = z.object({
  name: z.string().trim().min(1).max(100).transform((name) => name.replace(/\s+/g, " ")),
  type: z.enum(["strength", "conditioning", "cardio"]),
  metricType: z.enum(["weight_reps", "weight_distance", "reps_only", "duration", "distance", "completion"]),
});

export const saveCustomExerciseRequestSchema = exerciseDefinitionSchema.strict();
export const customExerciseSchema = exerciseDefinitionSchema.extend({ id: z.string().min(1) });
export type SaveCustomExerciseRequest = z.infer<typeof saveCustomExerciseRequestSchema>;
export type CustomExercise = z.infer<typeof customExerciseSchema>;

export const deleteCustomExerciseRequestSchema = z.object({
  id: z.string().regex(/^[a-f0-9]{64}$/),
}).strict();
export type DeleteCustomExerciseRequest = z.infer<typeof deleteCustomExerciseRequestSchema>;
