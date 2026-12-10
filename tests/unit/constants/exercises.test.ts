import { EXERCISES } from "@/constants/exercises";
import { EXERCISE_ID_PATTERN, toExerciseSlug } from "@/packages/shared/src/utils/exerciseRecords";

test("every exercise has a unique, valid ID", () => {
  const ids = EXERCISES.map((exercise) => exercise.id);
  expect(new Set(ids).size).toBe(ids.length);
  for (const id of ids) expect(id).toMatch(EXERCISE_ID_PATTERN);
});

// Workouts saved before exercise IDs existed are matched by a slug of their name.
// A renamed exercise keeps its old ID, so add it here instead of changing the ID.
const RENAMED_EXERCISE_IDS = new Set<string>();

test("IDs match the name slug unless the exercise was renamed", () => {
  for (const { id, name } of EXERCISES) {
    if (!RENAMED_EXERCISE_IDS.has(id)) expect(id).toBe(toExerciseSlug(name));
  }
});
