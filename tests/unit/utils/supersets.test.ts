import type { Exercise } from "@/packages/shared/src/types/workout";
import {
  addExercisesToSuperset, addSupersetRound, createSuperset, getSupersetValidationIssues, removeExerciseWithSuperset,
  removeLastSupersetRound, separateSuperset,
} from "@/packages/shared/src/utils/supersets";

const exercise = (id: string, count = 2): Exercise => ({
  id, name: id, metricType: "weight_reps", units: "kg", notes: "Keep this note",
  sets: Array.from({ length: count }, (_, i) => ({ id: `${id}-${i}`, weight: 20 + i, reps: 8 })),
});
const options = { exerciseIds: ["a", "b"], supersetId: "pair" };
const pair = () => createSuperset([exercise("a"), exercise("b")], options);

test.each([
  { ids: ["a", "c", "b", "d"], expected: ["a", "b", "c", "d"] },
  { ids: ["b", "c", "a", "d"], expected: ["c", "a", "b", "d"] },
])("pairing preserves other exercise order: $ids", ({ ids, expected }) => {
  const input = ids.map((id) => exercise(id));
  const before = JSON.parse(JSON.stringify(input));
  const result = createSuperset(input, options);
  expect(result.map((item) => item.id)).toEqual(expected);
  expect(result.filter((item) => item.supersetId === "pair").map((item) => item.id)).toEqual(["a", "b"]);
  expect(input).toEqual(before);
  expect(getSupersetValidationIssues(result)).toEqual([]);
});

test("mismatched counts require explicit permission and append only blank sets", () => {
  const input = [exercise("a", 3), exercise("b", 1)];
  expect(() => createSuperset(input, options)).toThrow("explicitly requested");
  let id = 0;
  const result = createSuperset(input, { ...options, fillMissingSets: { createSetId: () => `new-${id++}` } });
  expect(result[0].sets).toEqual(input[0].sets);
  expect(result[1].sets).toEqual([...input[1].sets, { id: "new-0" }, { id: "new-1" }]);
  expect(result[1].notes).toBe(input[1].notes);
  expect(input[1].sets).toHaveLength(1);
});

test("cannot pair an exercise with itself, a missing exercise, or an existing member", () => {
  expect(() => createSuperset([exercise("a")], { ...options, exerciseIds: ["a", "a"] })).toThrow("different");
  expect(() => createSuperset([exercise("a")], options)).toThrow("existing exercise");
  expect(() => createSuperset([...pair(), exercise("c")], { ...options, exerciseIds: ["a", "c"] })).toThrow("Separate");
});

test("rejects empty rounds, duplicate exercise identities, and reused group IDs", () => {
  expect(() => createSuperset([exercise("a", 0), exercise("b", 0)], options)).toThrow("at least one set");
  expect(() => createSuperset([exercise("a"), exercise("a"), exercise("b")], options)).toThrow("unique ID");
  expect(() => createSuperset([...pair(), exercise("c"), exercise("d")], {
    ...options, exerciseIds: ["c", "d"],
  })).toThrow("new, nonempty superset ID");
});

test.each(["", " ", " pair "])("rejects invalid group ID %j", (supersetId) => {
  expect(() => createSuperset([exercise("a"), exercise("b")], { ...options, supersetId })).toThrow();
});

test("separating preserves all exercise data and removes the field entirely", () => {
  const input = pair();
  expect(separateSuperset(input, "pair")).toEqual([exercise("a"), exercise("b")]);
  expect(input.every((item) => item.supersetId === "pair")).toBe(true);
});

test.each(["a", "b"])("deleting member %s leaves its partner intact and standalone", (id) => {
  const result = removeExerciseWithSuperset([...pair(), exercise("c")], id);
  expect(result).toEqual([exercise(id === "a" ? "b" : "a"), exercise("c")]);
});

test("deleting a standalone exercise leaves existing supersets intact", () => {
  expect(removeExerciseWithSuperset([...pair(), exercise("c")], "c")).toEqual(pair());
});

test("round operations update both members without changing input or other exercises", () => {
  const input = [...pair(), exercise("c")];
  let id = 0;
  const result = addSupersetRound(input, "pair", () => `new-${id++}`);
  expect(result.map((item) => item.sets.length)).toEqual([3, 3, 2]);
  expect(result[0].sets[2]).toEqual({ id: "new-0" });
  expect(result[1].sets[2]).toEqual({ id: "new-1" });
  expect(removeLastSupersetRound(result, "pair")).toEqual(input);
  expect(input.map((item) => item.sets.length)).toEqual([2, 2, 2]);
  const oneRound = removeLastSupersetRound(input, "pair");
  expect(() => removeLastSupersetRound(oneRound, "pair")).toThrow("at least one round");
});

test.each(["", "a-0", "same-new-id"])("invalid generated set IDs fail without mutating input: %j", (id) => {
  const input = pair();
  expect(() => addSupersetRound(input, "pair", () => id)).toThrow("unique, nonempty IDs");
  expect(input).toEqual(pair());
});

test("group operations reject unknown groups and malformed pairs", () => {
  expect(() => separateSuperset(pair(), "missing")).toThrow("not found");
  expect(() => addSupersetRound(pair().slice(0, 1), "pair", () => "new")).toThrow("at least two");
});

it("preserves individual rest while pairing and restores it when separating", () => {
  const original = [{ ...exercise("a"), restSeconds: 60 }, { ...exercise("b"), restSeconds: 120 }];
  const paired = createSuperset(original, options);
  expect(paired.map((item) => item.restSeconds)).toEqual([60, 120]);
  expect(paired.every((item) => item.supersetRestSeconds === undefined)).toBe(true);
  const configured = paired.map((item) => ({ ...item, supersetRestSeconds: 90 }));
  expect(separateSuperset(configured, "pair")).toEqual(original);
  expect(removeExerciseWithSuperset(configured, "a")).toEqual([original[1]]);
});

describe("supersets with more than two exercises", () => {
  const ids = (exercises: Exercise[]) => exercises.map((item) => item.id);
  const trio = () => createSuperset(["a", "b", "c"].map((id) => exercise(id)), { exerciseIds: ["a", "b", "c"], supersetId: "trio" });

  test("groups exercises in the order they were selected", () => {
    const result = createSuperset(["a", "x", "b", "c"].map((id) => exercise(id)), {
      exerciseIds: ["a", "c", "b"], supersetId: "trio",
    });
    expect(ids(result)).toEqual(["a", "c", "b", "x"]);
    expect(result.map((item) => item.supersetId)).toEqual(["trio", "trio", "trio", undefined]);
    expect(getSupersetValidationIssues(result)).toEqual([]);
  });

  test("fills every shorter exercise up to the longest", () => {
    let id = 0;
    const result = createSuperset([exercise("a", 1), exercise("b", 3), exercise("c", 2)], {
      exerciseIds: ["a", "b", "c"], supersetId: "trio", fillMissingSets: { createSetId: () => `new-${id++}` },
    });
    expect(result.map((item) => item.sets.length)).toEqual([3, 3, 3]);
  });

  test("requires at least two exercises", () => {
    expect(() => createSuperset([exercise("a")], { exerciseIds: ["a"], supersetId: "solo" })).toThrow("at least two");
  });

  test("adding moves exercises to the end of the superset and shares its rest", () => {
    const input = [...pair().map((item) => ({ ...item, supersetRestSeconds: 90 })), exercise("x"), exercise("c", 3)];
    let id = 0;
    const result = addExercisesToSuperset(input, {
      exerciseIds: ["c"], supersetId: "pair", fillMissingSets: { createSetId: () => `new-${id++}` },
    });
    expect(ids(result)).toEqual(["a", "b", "c", "x"]);
    expect(result.slice(0, 3).every((item) => item.supersetRestSeconds === 90 && item.sets.length === 3)).toBe(true);
    expect(getSupersetValidationIssues(result)).toEqual([]);
    expect(input).toHaveLength(4);
  });

  test("adding rejects grouped exercises, missing groups, and unapproved blank sets", () => {
    expect(() => addExercisesToSuperset(pair(), { exerciseIds: ["a"], supersetId: "pair" })).toThrow("Separate");
    expect(() => addExercisesToSuperset([exercise("a")], { exerciseIds: ["a"], supersetId: "none" })).toThrow("not found");
    expect(() => addExercisesToSuperset([...pair(), exercise("c", 1)], { exerciseIds: ["c"], supersetId: "pair" }))
      .toThrow("explicitly requested");
  });

  test.each(["a", "b", "c"])("deleting %s keeps the others together until one is left", (id) => {
    const remaining = removeExerciseWithSuperset(trio(), id);
    expect(remaining.map((item) => item.supersetId)).toEqual(["trio", "trio"]);
    expect(getSupersetValidationIssues(remaining)).toEqual([]);
    expect(removeExerciseWithSuperset(remaining, remaining[0].id)[0]).not.toHaveProperty("supersetId");
  });

  test("validation finds a problem in any member", () => {
    const [a, b, c] = trio();
    expect(getSupersetValidationIssues([a, b, { ...c, sets: [] }])[0].message).toMatch(/same nonzero number/);
    expect(getSupersetValidationIssues([a, b, { ...c, supersetRestSeconds: 60 }])[0].message).toMatch(/same rest/);
    expect(getSupersetValidationIssues([a, b, exercise("x"), c])[0].message).toMatch(/adjacent/);
    expect(getSupersetValidationIssues([a, b, { ...c, id: "b" }])[0].message).toMatch(/unique/);
  });
});
