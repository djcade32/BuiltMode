import { configureRestTimer, formatRestDuration } from "@/lib/utils/restTimer";
import { workoutExercisesSchema, activeWorkoutDraftSchema } from "@builtmode/shared/schemas/workout";
import { saveAsTemplateRequestSchema } from "@builtmode/shared/schemas/template";
import { makeExercise, makeActiveWorkoutDraft } from "../../test-utils/workout-fixtures";

it("updates and clears only the selected exercise without mutating its sets", () => {
  const exercises = [makeExercise({ id: "a" }), makeExercise({ id: "b" })];
  const result = configureRestTimer(exercises, "a", 90);
  expect(result[0].restSeconds).toBe(90);
  expect(result[0].sets).toBe(exercises[0].sets);
  expect(result[1]).toBe(exercises[1]);
  expect(exercises[0].restSeconds).toBeUndefined();
  expect(configureRestTimer(result, "a", undefined)).toEqual(exercises);
});

it("updates both members from either member while preserving standalone durations", () => {
  const exercises = [makeExercise({ id: "a", supersetId: "pair", restSeconds: 60 }),
    makeExercise({ id: "b", supersetId: "pair", restSeconds: 120 })];
  const result = configureRestTimer(exercises, "b", 90);
  expect(result.map((exercise) => exercise.supersetRestSeconds)).toEqual([90, 90]);
  expect(result.map((exercise) => exercise.restSeconds)).toEqual([60, 120]);
  expect(configureRestTimer(result, "a", undefined)).toEqual(exercises);
});

it.each([0, -1, 1.5, NaN, Infinity])("rejects invalid duration %s", (seconds) => {
  expect(() => configureRestTimer([makeExercise()], "exercise-1", seconds)).toThrow();
  expect(workoutExercisesSchema.safeParse([makeExercise({ restSeconds: seconds })]).success).toBe(false);
});

it("round-trips optional rest through draft and template schemas", () => {
  const draft = makeActiveWorkoutDraft();
  expect(activeWorkoutDraftSchema.parse(draft).exercises[0].restSeconds).toBeUndefined();
  draft.exercises = configureRestTimer(draft.exercises, draft.exercises[0].id, 90);
  expect(activeWorkoutDraftSchema.parse(draft).exercises[0].restSeconds).toBe(90);
  expect(saveAsTemplateRequestSchema.parse({ id: "template", name: "Workout", exercises: draft.exercises })
    .exercises[0].restSeconds).toBe(90);
});

it("rejects inconsistent group rest and group rest on a standalone exercise", () => {
  expect(workoutExercisesSchema.safeParse([makeExercise({ supersetRestSeconds: 90 })]).success).toBe(false);
  expect(workoutExercisesSchema.safeParse([
    makeExercise({ id: "a", supersetId: "pair", supersetRestSeconds: 90 }),
    makeExercise({ id: "b", supersetId: "pair" }),
  ]).success).toBe(false);
});

it("formats minutes and padded seconds", () => {
  expect([15, 60, 90, 300].map(formatRestDuration)).toEqual(["0:15", "1:00", "1:30", "5:00"]);
});
