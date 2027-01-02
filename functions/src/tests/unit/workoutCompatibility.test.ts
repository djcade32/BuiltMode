/// <reference types="jest" />
import { saveAsTemplateRequestSchema, saveAsTemplateResponseSchema } from "../../../../packages/shared/src/schemas/template";
import { activeWorkoutDraftSchema, completeWorkoutRequestSchema } from "../../../../packages/shared/src/schemas/workout";
import { normalizeExerciseUnits } from "../../../../packages/shared/src/utils/exerciseUnits";

const exercise = { id: "e1", name: "Bench Press", metricType: "weight_reps" as const, sets: [{ id: "s1", weight: 225, reps: 10 }] };
const parse = (value: any) => completeWorkoutRequestSchema.safeParse({ sessionId: "w1", duration: 14, exercises: [value] });
test("legacy copied/template exercises without units pass and gain historic defaults", () => {
  const result = parse(exercise);
  expect(result.success).toBe(true);
  if (result.success) expect(result.data.exercises[0]).toEqual({ ...exercise, units: "lbs" });
  expect(exercise).not.toHaveProperty("units");
});
test.each(["kg", "lbs", null])("explicit units %s are preserved", (units) => {
  const result = parse({ ...exercise, units });
  expect(result.success).toBe(true);
  if (result.success) expect(result.data.exercises[0].units).toBe(units);
});
test("legacy set units take precedence over defaults without converting values", () => {
  const input = { ...exercise, sets: [{ id: "s1", weight: 100, weightUnit: "kg" as const, reps: 5 }] };
  expect(normalizeExerciseUnits(input)).toEqual({ ...input, units: "kg" });
});
test.each(["km", "m", "yd", "mi"] as const)("preserves legacy distance unit %s", (distanceUnit) => {
  const input = { ...exercise, metricType: "distance" as const, sets: [{ id: "s1", distanceMiles: 10, distanceUnit }] };
  expect(normalizeExerciseUnits(input)).toEqual({ ...input, units: distanceUnit });
});
test.each(["reps_only", "duration", "calories", "time"])("unitless %s receives null", (metricType) => {
  const result = parse({ ...exercise, metricType });
  expect(result.success).toBe(true);
  if (result.success) expect(result.data.exercises[0].units).toBeNull();
});
test("conflicting legacy set units are preserved rather than guessed or converted", () => {
  const input = { ...exercise, sets: [{ id: "a", weight: 100, weightUnit: "kg" as const }, { id: "b", weight: 225, weightUnit: "lbs" as const }] };
  expect(normalizeExerciseUnits(input)).toEqual({ ...input, units: null });
});
test.each([
  { ...exercise, units: "invalid" },
  { ...exercise, sets: [{ id: "s1", weight: -10 }] },
  { ...exercise, sets: [{ id: "s1", reps: "10" }] },
  { ...exercise, sets: [{ id: "s1", reps: 1.5 }] },
])("invalid data remains rejected", (value) => expect(parse(value).success).toBe(false));

test("a run keeps its pace signature", () => {
  const sets = [{ id: "s1", distanceMiles: 3, durationSec: 1500, paceSignature: Array(40).fill(1) }];
  const result = parse({ ...exercise, metricType: "distance", units: "mi", sets });
  expect(result.success && result.data.exercises[0].sets).toEqual(sets);
});

test("the template callable accepts the same legacy exercise data", () => {
  const result = saveAsTemplateRequestSchema.safeParse({ id: "t1", name: "Test", workoutType: "strength", exercises: [exercise] });
  expect(result.success).toBe(true);
  if (result.success) expect(result.data.exercises[0].units).toBe("lbs");
});

const firstMember = { ...exercise, supersetId: "pair" };
const secondMember = { ...exercise, id: "e2", metricType: "duration", sets: [{ id: "s2", durationSec: 30 }], supersetId: "pair" };
const workoutSchemas = [
  { name: "completion", schema: completeWorkoutRequestSchema, base: { sessionId: "w1", duration: 14 } },
  { name: "draft", schema: activeWorkoutDraftSchema, base: { sessionId: "w1", uid: "u1", startedAtMs: 1, lastEditedAtMs: 1, status: "active" } },
  { name: "template request", schema: saveAsTemplateRequestSchema, base: { id: "t1", name: "Test" } },
  { name: "template response", schema: saveAsTemplateResponseSchema, base: { id: "t1", name: "Test" } },
];

describe.each(workoutSchemas)("superset compatibility: $name", ({ schema, base }) => {
  test("preserves grouping, mixed metrics, and entered values", () => {
    const result = schema.parse({ ...base, exercises: [firstMember, secondMember] });
    expect(result.exercises).toEqual([
      { ...firstMember, units: "lbs" }, { ...secondMember, units: null },
    ]);
  });

  test("accepts multiple groups and standalone exercises", () => {
    const exercises = [firstMember, secondMember, { ...exercise, id: "solo" },
      { ...firstMember, id: "e3", supersetId: "pair2" }, { ...secondMember, id: "e4", supersetId: "pair2" }];
    expect(schema.safeParse({ ...base, exercises }).success).toBe(true);
  });

  test("accepts more than two members", () => {
    const exercises = [firstMember, secondMember, { ...firstMember, id: "e3" }];
    expect(schema.safeParse({ ...base, exercises }).success).toBe(true);
  });

  test.each([
    { name: "one member", exercises: [firstMember] },
    { name: "nonadjacent members", exercises: [firstMember, { ...exercise, id: "solo" }, secondMember] },
    { name: "unequal sets", exercises: [firstMember, { ...secondMember, sets: [] }] },
    { name: "zero rounds", exercises: [{ ...firstMember, sets: [] }, { ...secondMember, sets: [] }] },
    { name: "same exercise ID", exercises: [firstMember, { ...secondMember, id: firstMember.id }] },
    { name: "ambiguous member ID", exercises: [firstMember, secondMember, exercise] },
    { name: "blank group ID", exercises: [{ ...firstMember, supersetId: " " }] },
  ])("rejects $name", ({ exercises }) => {
    const result = schema.safeParse({ ...base, exercises });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues.some((issue) => issue.path[0] === "exercises")).toBe(true);
  });

  test("legacy empty workouts and standalone exercises with no sets remain accepted", () => {
    expect(schema.safeParse({ ...base, exercises: [] }).success).toBe(true);
    const result = schema.parse({ ...base, exercises: [{ ...exercise, sets: [] }] });
    expect(result.exercises[0]).not.toHaveProperty("supersetId");
  });
});
