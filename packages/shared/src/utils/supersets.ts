import type { Exercise, ExerciseSet } from "../types/workout.js";

type SupersetValidationIssue = { exerciseIndex: number; message: string };

export function getSupersetValidationIssues(exercises: readonly Exercise[]): SupersetValidationIssue[] {
  const groups = new Map<string, number[]>();
  const issues: SupersetValidationIssue[] = [];

  exercises.forEach((exercise, index) => {
    if (exercise.supersetId === undefined) {
      if (exercise.supersetRestSeconds !== undefined) {
        issues.push({ exerciseIndex: index, message: "Superset rest requires a superset." });
      }
      return;
    }
    if (!exercise.supersetId.trim()) {
      issues.push({ exerciseIndex: index, message: "A superset ID cannot be empty." });
      return;
    }
    const members = groups.get(exercise.supersetId) ?? [];
    members.push(index);
    groups.set(exercise.supersetId, members);
  });

  for (const members of groups.values()) {
    const [firstIndex, secondIndex] = members;
    const first = exercises[firstIndex];
    const second = exercises[secondIndex];
    let message: string | undefined;

    if (members.length !== 2) {
      message = "A superset must contain exactly two exercises.";
    } else if (first.id === second.id || exercises.some((exercise, index) =>
      index !== firstIndex && index !== secondIndex && (exercise.id === first.id || exercise.id === second.id))) {
      message = "Superset members must have unique exercise IDs.";
    } else if (secondIndex !== firstIndex + 1) {
      message = "Superset exercises must be adjacent.";
    } else if (first.supersetRestSeconds !== second.supersetRestSeconds) {
      message = "Superset members must share the same rest duration.";
    } else if (first.sets.length === 0 || first.sets.length !== second.sets.length) {
      message = "Superset exercises must have the same nonzero number of sets.";
    }

    if (message) issues.push({ exerciseIndex: firstIndex, message });
  }
  return issues;
}

function assertValidSupersets(exercises: readonly Exercise[]): void {
  const [issue] = getSupersetValidationIssues(exercises);
  if (issue) throw new Error(issue.message);
}

function getExercise(exercises: readonly Exercise[], exerciseId: string): Exercise {
  const matches = exercises.filter((exercise) => exercise.id === exerciseId);
  if (matches.length !== 1) throw new Error("Select one existing exercise with a unique ID.");
  return matches[0];
}

function getSuperset(exercises: readonly Exercise[], supersetId: string): [Exercise, Exercise] {
  assertValidSupersets(exercises);
  const members = exercises.filter((exercise) => exercise.supersetId === supersetId);
  if (members.length !== 2) throw new Error("Superset not found.");
  return [members[0], members[1]];
}

// IDs come from the caller so these helpers work in both the app and backend.
function blankSetFactory(exercises: readonly Exercise[], createSetId: () => string): () => ExerciseSet {
  const usedIds = new Set(exercises.flatMap((exercise) => exercise.sets.map((set) => set.id)));
  return () => {
    const id = createSetId();
    if (!id.trim() || usedIds.has(id)) throw new Error("New sets must have unique, nonempty IDs.");
    usedIds.add(id);
    return { id };
  };
}

type CreateSupersetOptions = {
  firstExerciseId: string;
  secondExerciseId: string;
  supersetId: string;
  /** Supply only after the user agrees to append blank sets to the shorter exercise. */
  fillMissingSets?: { createSetId: () => string };
};

/** Structural edits only: callers must check active progress and timer eligibility. */
export function createSuperset(exercises: readonly Exercise[], options: CreateSupersetOptions): Exercise[] {
  assertValidSupersets(exercises);
  const { firstExerciseId, secondExerciseId, supersetId, fillMissingSets } = options;
  const first = getExercise(exercises, firstExerciseId);
  const second = getExercise(exercises, secondExerciseId);
  if (first.id === second.id) throw new Error("Select two different exercises.");
  if (first.supersetId !== undefined || second.supersetId !== undefined) {
    throw new Error("Separate existing supersets before pairing their exercises.");
  }
  if (!supersetId.trim() || supersetId !== supersetId.trim() || exercises.some((e) => e.supersetId === supersetId)) {
    throw new Error("Use a new, nonempty superset ID without surrounding whitespace.");
  }

  const roundCount = Math.max(first.sets.length, second.sets.length);
  if (roundCount === 0) throw new Error("Add at least one set before creating a superset.");
  if (first.sets.length !== second.sets.length && !fillMissingSets) {
    throw new Error("Set counts must match unless adding blank sets is explicitly requested.");
  }
  const createBlankSet = fillMissingSets ? blankSetFactory(exercises, fillMissingSets.createSetId) : undefined;
  const pair = [first, second].map((exercise) => {
    const sets = [...exercise.sets];
    if (createBlankSet) {
      while (sets.length < roundCount) sets.push(createBlankSet());
    }
    return { ...exercise, supersetId, sets };
  });

  // Remove the partner from its old position; retain the initiator's position relative to other exercises.
  return exercises.flatMap((exercise) => {
    if (exercise.id === second.id) return [];
    return exercise.id === first.id ? pair : [exercise];
  });
}

export function separateSuperset(exercises: readonly Exercise[], supersetId: string): Exercise[] {
  getSuperset(exercises, supersetId);
  return exercises.map((exercise) => {
    if (exercise.supersetId !== supersetId) return exercise;
    const standalone = { ...exercise };
    delete standalone.supersetId;
    delete standalone.supersetRestSeconds;
    return standalone;
  });
}

export function removeExerciseWithSuperset(exercises: readonly Exercise[], exerciseId: string): Exercise[] {
  assertValidSupersets(exercises);
  const exercise = getExercise(exercises, exerciseId);
  const ungrouped = exercise.supersetId === undefined ? exercises : separateSuperset(exercises, exercise.supersetId);
  return ungrouped.filter((item) => item.id !== exerciseId);
}

export function addSupersetRound(
  exercises: readonly Exercise[], supersetId: string, createSetId: () => string,
): Exercise[] {
  getSuperset(exercises, supersetId);
  const createBlankSet = blankSetFactory(exercises, createSetId);
  return exercises.map((exercise) => exercise.supersetId === supersetId
    ? { ...exercise, sets: [...exercise.sets, createBlankSet()] }
    : exercise);
}

/** Callers must protect completed rounds and confirm removal of entered values. */
export function removeLastSupersetRound(exercises: readonly Exercise[], supersetId: string): Exercise[] {
  const [first] = getSuperset(exercises, supersetId);
  if (first.sets.length <= 1) throw new Error("A superset must retain at least one round.");
  return exercises.map((exercise) => exercise.supersetId === supersetId
    ? { ...exercise, sets: exercise.sets.slice(0, -1) }
    : exercise);
}
