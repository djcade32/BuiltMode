import { flattenWorkoutGroups, getWorkoutGroups } from "@/lib/utils/workoutGroups";
import { makeExercise } from "../../test-utils/workout-fixtures";

const pair = (id: string) => [1, 2].map((number) => makeExercise({ id: `${id}${number}`, supersetId: id }));

test("derives labels only for supersets and preserves every exercise", () => {
  const exercises = [makeExercise(), ...pair("x"), makeExercise({ id: "solo" }), ...pair("y")];
  const groups = getWorkoutGroups(exercises);
  expect(groups.map((group) => group.kind === "superset" ? group.label : "solo")).toEqual(["solo", "A", "solo", "B"]);
  expect(flattenWorkoutGroups(groups)).toEqual(exercises);
  expect(exercises[1]).not.toHaveProperty("label");
});

test("reorders whole pairs and recalculates labels", () => {
  const groups = getWorkoutGroups([...pair("x"), ...pair("y")]);
  const reordered = flattenWorkoutGroups([groups[1], groups[0]]);
  expect(reordered.map((exercise) => exercise.id)).toEqual(["y1", "y2", "x1", "x2"]);
  expect(getWorkoutGroups(reordered)[0]).toMatchObject({ supersetId: "y", label: "A" });
});

test("supports more than 26 supersets and does not drop an orphaned exercise", () => {
  const groups = getWorkoutGroups(Array.from({ length: 27 }, (_, index) => pair(`${index}`)).flat());
  expect(groups[26]).toMatchObject({ label: "AA" });
  expect(getWorkoutGroups(pair("x").slice(0, 1))[0].exercises).toHaveLength(1);
  expect(getWorkoutGroups([])).toEqual([]);
});
