import { getCurrentSetIndex, getNextExerciseIndex, getUpcomingExerciseIndex, getSupersetProgress } from "@/lib/utils/workoutProgression";
import { makeExercise } from "../../test-utils/workout-fixtures";

const exercises = ["a", "b", "c"].map((id, index) => makeExercise({
  id, supersetId: index < 2 ? "pair" : undefined,
  sets: [{ id: `${id}1` }, { id: `${id}2` }],
}));

test("counts only corresponding completed sets as rounds, including out-of-order progress", () => {
  expect(getSupersetProgress(exercises.slice(0, 2), {
    a: { sets: [{ id: "a1" }], completed: false }, b: { sets: [{ id: "b2" }], completed: false },
  })).toEqual({ totalRounds: 2, completedRounds: 0 });
  expect(getSupersetProgress(exercises.slice(0, 2), {
    a: { sets: [{ id: "a2" }, { id: "obsolete" }], completed: false }, b: { sets: [{ id: "b2" }], completed: false },
  })).toEqual({ totalRounds: 2, completedRounds: 1 });
});

test("selects sets by ID even with out-of-order or obsolete progress", () => {
  expect(getCurrentSetIndex(exercises[0], { a: { sets: [{ id: "a2" }, { id: "deleted" }], completed: false } })).toBe(0);
  expect(getCurrentSetIndex(exercises[0], { a: { sets: [], completed: true } })).toBe(-1);
  expect(getCurrentSetIndex(undefined, null)).toBe(-1);
  expect(getCurrentSetIndex(exercises[0], { a: { sets: [null, {}, { id: 42 }], completed: false } })).toBe(0);
});

test("preview alternates partners without modifying progress", () => {
  const progress = { a: { sets: [{ id: "a1" }], completed: false } };
  expect(getUpcomingExerciseIndex(exercises, progress, 1)).toBe(0);
  expect(progress).toEqual({ a: { sets: [{ id: "a1" }], completed: false } });
  expect(getUpcomingExerciseIndex(exercises, {}, 0)).toBe(1);
});

test("manual switching catches up the earliest unfinished round before moving on", () => {
  expect(getNextExerciseIndex(exercises, { b: { sets: exercises[1].sets, completed: true } }, 1)).toBe(0);
  expect(getNextExerciseIndex(exercises, {
    a: { sets: [{ id: "a2" }], completed: false }, b: { sets: [{ id: "b1" }], completed: false },
  }, 1)).toBe(0);
});

test("standalone exercises finish their own sets before advancing and wrap to unfinished work", () => {
  expect(getNextExerciseIndex(exercises, {}, 2)).toBe(2);
  expect(getUpcomingExerciseIndex(exercises, { c: { sets: [{ id: "c1" }], completed: false } }, 2)).toBe(0);
});

test("exits finished groups and returns null when all work is done", () => {
  const progress = Object.fromEntries(exercises.map((e) => [e.id, { sets: e.sets, completed: true }]));
  expect(getNextExerciseIndex(exercises, { ...progress, c: { sets: [], completed: false } }, 1)).toBe(2);
  expect(getNextExerciseIndex(exercises, progress, 1)).toBeNull();
  expect(getNextExerciseIndex([], {}, 0)).toBeNull();
  expect(getNextExerciseIndex(exercises, {}, 99)).toBeNull();
});

test("entering another superset resumes its earliest unfinished round", () => {
  const otherPair = exercises.slice(0, 2).map((e) => ({ ...e, id: `other-${e.id}`, supersetId: "other" }));
  const all = [...exercises, ...otherPair];
  const progress = { c: { sets: exercises[2].sets, completed: true }, "other-a": { sets: [{ id: "a1" }], completed: false } };
  expect(getNextExerciseIndex(all, progress, 2)).toBe(4);
});

test("a superset of three goes through every member before the next round", () => {
  const trio = exercises.map((exercise) => ({ ...exercise, supersetId: "trio" }));
  const progress = { a: { sets: [{ id: "a1" }], completed: false }, b: { sets: [{ id: "b1" }], completed: false } };
  expect(getNextExerciseIndex(trio, progress, 1)).toBe(2);
  expect(getSupersetProgress(trio, progress)).toEqual({ totalRounds: 2, completedRounds: 0 });
  const roundDone = { ...progress, c: { sets: [{ id: "c1" }], completed: false } };
  expect(getNextExerciseIndex(trio, roundDone, 2)).toBe(0);
  expect(getSupersetProgress(trio, roundDone)).toEqual({ totalRounds: 2, completedRounds: 1 });
});
