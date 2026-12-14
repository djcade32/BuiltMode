import { configureRestTimer, formatRestDuration, getTimerRemainingSeconds, getAutomaticRestSeconds, isExerciseFinished, type WorkoutTimer } from "@/lib/utils/restTimer";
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

it("calculates countdowns from deadlines and clamps expired time to zero", () => {
  const timer: WorkoutTimer = { id: "timer", revision: 0, workoutId: "workout", kind: "manual", label: "Manual", endsAtMs: 10500, pausedSeconds: 0 };
  expect(getTimerRemainingSeconds(timer, 10000)).toBe(1);
  expect(getTimerRemainingSeconds(timer, 11000)).toBe(0);
  expect(getTimerRemainingSeconds({ ...timer, endsAtMs: null, pausedSeconds: 25 }, 99999)).toBe(25);
});

it("recognizes rounds completed in either exercise order", () => {
  const exercises = [makeExercise({ id: "a", supersetId: "pair", supersetRestSeconds: 90, sets: [{ id: "a1" }, { id: "a2" }] }),
    makeExercise({ id: "b", supersetId: "pair", supersetRestSeconds: 90, sets: [{ id: "b1" }, { id: "b2" }] })];
  const progress = { a: { sets: [{ id: "a1" }], completed: false }, b: { sets: [{ id: "b2" }], completed: false } };
  expect(getAutomaticRestSeconds(exercises, "a", "a1", progress)).toBeUndefined();
  progress.b.sets.push({ id: "b1" });
  expect(getAutomaticRestSeconds(exercises, "a", "a1", progress)).toBe(90);
});

it("skips rest after the set that finishes an exercise, even when sets were done out of order", () => {
  const exercises = [makeExercise({ id: "a", restSeconds: 60, sets: [{ id: "a1" }, { id: "a2" }] } as any)];
  expect(getAutomaticRestSeconds(exercises, "a", "a2", { a: { sets: [{ id: "a2" }], completed: false } })).toBe(60);
  const finished = { a: { sets: [{ id: "a2" }, { id: "a1" }], completed: true } };
  expect(getAutomaticRestSeconds(exercises, "a", "a1", finished)).toBeUndefined();
  expect(isExerciseFinished(exercises, "a", finished)).toBe(true);
});

it("skips rest after a superset's last round", () => {
  const exercises = [makeExercise({ id: "a", supersetId: "pair", supersetRestSeconds: 90, sets: [{ id: "a1" }] } as any),
    makeExercise({ id: "b", supersetId: "pair", supersetRestSeconds: 90, sets: [{ id: "b1" }] } as any)];
  const progress = { a: { sets: [{ id: "a1" }], completed: true }, b: { sets: [{ id: "b1" }], completed: true } };
  expect(getAutomaticRestSeconds(exercises, "b", "b1", progress)).toBeUndefined();
  expect(isExerciseFinished(exercises, "a", { ...progress, b: { sets: [], completed: false } })).toBe(false);
});

it("rests only after the last member of a larger superset", () => {
  const exercises = ["a", "b", "c"].map((id) => makeExercise({
    id, supersetId: "trio", supersetRestSeconds: 90, sets: [{ id: `${id}1` }, { id: `${id}2` }],
  }));
  const done = (id: string) => ({ sets: [{ id: `${id}1` }], completed: false });
  expect(getAutomaticRestSeconds(exercises, "b", "b1", { a: done("a"), b: done("b") })).toBeUndefined();
  expect(getAutomaticRestSeconds(exercises, "c", "c1", { a: done("a"), b: done("b"), c: done("c") })).toBe(90);
});
