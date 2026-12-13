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

  for (const indexes of groups.values()) {
    const firstIndex = indexes[0];
    const first = exercises[firstIndex];
    const members = indexes.map((index) => exercises[index]);
    const memberIds = new Set(members.map((member) => member.id));
    let message: string | undefined;

    if (members.length < 2) {
      message = "A superset must contain at least two exercises.";
    } else if (exercises.filter((exercise) => memberIds.has(exercise.id)).length !== members.length
      || memberIds.size !== members.length) {
      message = "Superset members must have unique exercise IDs.";
    } else if (indexes.some((index, position) => index !== firstIndex + position)) {
      message = "Superset exercises must be adjacent.";
    } else if (members.some((member) => member.supersetRestSeconds !== first.supersetRestSeconds)) {
      message = "Superset members must share the same rest duration.";
    } else if (first.sets.length === 0 || members.some((member) => member.sets.length !== first.sets.length)) {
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

function getSuperset(exercises: readonly Exercise[], supersetId: string): Exercise[] {
  assertValidSupersets(exercises);
  const members = exercises.filter((exercise) => exercise.supersetId === supersetId);
  if (members.length === 0) throw new Error("Superset not found.");
  return members;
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

/** Supply only after the user agrees to append blank sets to the shorter exercises. */
type FillMissingSets = { createSetId: () => string };

type SupersetExercisesOptions = {
  supersetId: string;
  /** In the order they will be performed. */
  exerciseIds: readonly string[];
  fillMissingSets?: FillMissingSets;
};

function getUngroupedExercises(exercises: readonly Exercise[], exerciseIds: readonly string[]): Exercise[] {
  if (new Set(exerciseIds).size !== exerciseIds.length) throw new Error("Select different exercises.");
  const selected = exerciseIds.map((id) => getExercise(exercises, id));
  if (selected.some((exercise) => exercise.supersetId !== undefined)) {
    throw new Error("Separate existing supersets before grouping their exercises.");
  }
  return selected;
}

/** Puts every member where the first one is, with matching set counts. Other exercises keep their order. */
function groupExercises(
  exercises: readonly Exercise[], members: readonly Exercise[], supersetId: string, fillMissingSets?: FillMissingSets,
): Exercise[] {
  const roundCount = Math.max(...members.map((member) => member.sets.length));
  if (roundCount === 0) throw new Error("Add at least one set before creating a superset.");
  if (members.some((member) => member.sets.length !== roundCount) && !fillMissingSets) {
    throw new Error("Set counts must match unless adding blank sets is explicitly requested.");
  }
  const createBlankSet = fillMissingSets ? blankSetFactory(exercises, fillMissingSets.createSetId) : undefined;
  const { supersetRestSeconds } = members[0];
  const grouped = members.map((member) => {
    const sets = [...member.sets];
    if (createBlankSet) {
      while (sets.length < roundCount) sets.push(createBlankSet());
    }
    return { ...member, supersetId, sets, ...(supersetRestSeconds !== undefined && { supersetRestSeconds }) };
  });

  const memberIds = new Set(members.map((member) => member.id));
  return exercises.flatMap((exercise) => {
    if (exercise.id === members[0].id) return grouped;
    return memberIds.has(exercise.id) ? [] : [exercise];
  });
}

/** Structural edits only: callers must check active progress and timer eligibility. */
export function createSuperset(exercises: readonly Exercise[], options: SupersetExercisesOptions): Exercise[] {
  assertValidSupersets(exercises);
  const { exerciseIds, supersetId, fillMissingSets } = options;
  const members = getUngroupedExercises(exercises, exerciseIds);
  if (members.length < 2) throw new Error("Select at least two exercises.");
  if (!supersetId.trim() || supersetId !== supersetId.trim() || exercises.some((e) => e.supersetId === supersetId)) {
    throw new Error("Use a new, nonempty superset ID without surrounding whitespace.");
  }
  return groupExercises(exercises, members, supersetId, fillMissingSets);
}

/** Appends exercises to a superset. Callers must check active progress and timer eligibility. */
export function addExercisesToSuperset(exercises: readonly Exercise[], options: SupersetExercisesOptions): Exercise[] {
  const { exerciseIds, supersetId, fillMissingSets } = options;
  const members = getSuperset(exercises, supersetId);
  const added = getUngroupedExercises(exercises, exerciseIds);
  return groupExercises(exercises, [...members, ...added], supersetId, fillMissingSets);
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

/** The rest of the superset stays together. A last remaining member becomes a standalone exercise. */
export function removeExerciseWithSuperset(exercises: readonly Exercise[], exerciseId: string): Exercise[] {
  assertValidSupersets(exercises);
  const { supersetId } = getExercise(exercises, exerciseId);
  const isPair = supersetId !== undefined && getSuperset(exercises, supersetId).length === 2;
  const remaining = isPair ? separateSuperset(exercises, supersetId) : exercises;
  return remaining.filter((item) => item.id !== exerciseId);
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
