import type { LastSet } from "@/lib/utils/lastSession";
import {
  changeRepRangeInWorkout,
  clearPlannedReps,
  fillLastReps,
  formatRepRange,
  withRepRange,
  withShownReps,
} from "@/lib/utils/repRange";
import { createWorkoutLiveActivityState } from "@/services/widgets/createWorkoutLiveActivityState";
import { makeActiveWorkoutDraft, makeExercise } from "../../test-utils/workout-fixtures";

const repRange = { min: 8, max: 12 };
const lastSet = (reps: number): LastSet => ({ date: "Dec 19", summary: "", shortSummary: "", values: { reps } });

test("formats a range, or one number when both ends match", () => {
  expect(formatRepRange(repRange)).toBe("8–12");
  expect(formatRepRange({ min: 5, max: 5 })).toBe("5");
});

test("setting a range keeps its low end on each set, and clearing removes only the range", () => {
  const exercise = makeExercise({ sets: [{ id: "1", weight: 135, reps: 10 }, { id: "2" }] });
  const ranged = withRepRange(exercise, repRange);
  expect(ranged).toMatchObject({ repRange, sets: [{ id: "1", weight: 135, reps: 8 }, { id: "2", reps: 8 }] });

  const cleared = withRepRange(ranged, undefined);
  // Firebase would send an undefined range as null, so the key itself must be gone.
  expect("repRange" in cleared).toBe(false);
  expect(cleared.sets).toEqual(ranged.sets);
});

test("clears planned reps only when there is a range", () => {
  const exercise = makeExercise({ sets: [{ id: "1", weight: 135, reps: 10 }] });
  expect(clearPlannedReps(exercise)).toBe(exercise);
  expect(clearPlannedReps({ ...exercise, repRange }).sets).toEqual([{ id: "1", weight: 135 }]);
});

test("fills last time's reps without replacing any already there", () => {
  const exercise = makeExercise({ repRange, sets: [{ id: "1", reps: 0 }, { id: "2" }, { id: "3" }] });
  const filled = fillLastReps(exercise, [lastSet(11), lastSet(10), null]);
  expect(filled.sets).toEqual([{ id: "1", reps: 0 }, { id: "2", reps: 10 }, { id: "3" }]);
  expect(fillLastReps(filled, [lastSet(11), lastSet(9), null])).toBe(filled);
});

test("ignores last time's reps when it has none, or the exercise has no range", () => {
  const exercise = makeExercise({ sets: [{ id: "1" }] });
  expect(fillLastReps(exercise, [lastSet(10)])).toBe(exercise);
  const ranged = { ...exercise, repRange };
  expect(fillLastReps(ranged, [lastSet(0)])).toBe(ranged);
  expect(fillLastReps(ranged, [{ ...lastSet(10), values: null }])).toBe(ranged);
});

test("the lock screen shows the low end until there are reps", () => {
  const getReps = (reps?: number) => {
    const set = { id: "1", ...(reps !== undefined && { reps }) };
    const exercise = makeExercise({ repRange, sets: [set] });
    expect(withShownReps(exercise, set).reps).toBe(reps ?? 8);
    return createWorkoutLiveActivityState({
      workout: { ...makeActiveWorkoutDraft(), exercises: [exercise] },
      workoutProgress: {}, currentExerciseIndex: 0, elapsedSeconds: 0, nowMs: 0, isPaused: false,
    }).reps;
  };
  expect(getReps()).toBe(8);
  expect(getReps(11)).toBe(11);
});

describe("changing the range during a workout", () => {
  test("adding one keeps completed and entered reps, and empties sets without any", () => {
    const exercise = makeExercise({
      sets: [{ id: "1", weight: 135, reps: 15 }, { id: "2" }, { id: "3", reps: 10 }, { id: "4", reps: 0 }, { id: "5" }],
    });
    const ranged = changeRepRangeInWorkout(exercise, repRange, ["1", "2"]);
    expect(ranged.repRange).toEqual(repRange);
    // Set 2 was completed while showing 0, so it must not start showing 8.
    expect(ranged.sets).toEqual([
      { id: "1", weight: 135, reps: 15 }, { id: "2", reps: 0 }, { id: "3", reps: 10 }, { id: "4" }, { id: "5" },
    ]);
  });

  test("changing one moves only empty sets to the new low end", () => {
    const exercise = makeExercise({ repRange, sets: [{ id: "1", reps: 8 }, { id: "2", reps: 11 }, { id: "3" }] });
    const changed = changeRepRangeInWorkout(exercise, { min: 5, max: 7 }, ["1"]);
    expect(changed.sets.map((set) => withShownReps(changed, set).reps)).toEqual([8, 11, 5]);
  });

  test("clearing one keeps every number shown", () => {
    const exercise = makeExercise({ repRange, sets: [{ id: "1", reps: 11 }, { id: "2", reps: 0 }, { id: "3" }] });
    const cleared = changeRepRangeInWorkout(exercise, undefined, ["1"]);
    expect("repRange" in cleared).toBe(false);
    expect(cleared.sets.map((set) => set.reps)).toEqual([11, 0, 8]);
  });
});
