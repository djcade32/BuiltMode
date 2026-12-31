import {
  EXERCISES,
  getCatalogExercise,
  getDefaultUnits,
  getSupersetValidationIssues,
  type MuscleGroup,
  toCustomExerciseId,
} from "@builtmode/shared";
import {
  AiTemplateExercise,
  AiTemplateSet,
  createAiTemplateRequestSchema,
  editAiTemplateRequestSchema,
  KeptTemplateExercise,
  searchExercisesRequestSchema,
} from "@builtmode/shared/schemas/aiTemplate";
import { customExerciseSchema } from "@builtmode/shared/schemas/custom-exercise";
import { SaveAsTemplateResponse } from "@builtmode/shared/types/template";
import { Exercise, ExerciseMetricType, ExerciseSet, ExerciseType } from "@builtmode/shared/types/workout";
import { Timestamp } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/v2/https";
import { randomUUID } from "node:crypto";
import { getTemplate } from "../firestore/template.js";
import { getUserByUid } from "../firestore/user.js";
import { db } from "../lib/firebaseAdmin.js";
import { assertAccountActive } from "../services/accountDeletionGuard.js";
import { Template } from "../types/template.js";
import { assertAllowed, getLastSavedAt, toReadableTemplate } from "./aiTraining.js";
import { handleSaveAsTemplate } from "./template.js";

const MAX_SEARCH_RESULTS = 20;

export type AvailableExercise = {
  exerciseId: string;
  name: string;
  type: ExerciseType;
  metricTypes: ExerciseMetricType[];
  defaultMetricType: ExerciseMetricType;
  /** Missing for most cardio, and for custom exercises without any picked. */
  mainMuscles?: MuscleGroup[];
  /** Built-in exercises only. */
  supportingMuscles?: MuscleGroup[];
};

type SetValue = keyof AiTemplateSet;

/** The values a set can hold for each metric. */
const SET_VALUES_BY_METRIC: Partial<Record<ExerciseMetricType, SetValue[]>> = {
  weight_reps: ["weight", "reps"],
  weight_distance: ["weight", "distance"],
  reps_only: ["reps"],
  duration: ["durationSec"],
  distance: ["distance"],
};

/** Finds built-in exercises and the user's own custom exercises, best matches first. */
export async function searchExercises(uid: string, input: unknown): Promise<AvailableExercise[]> {
  const parsed = searchExercisesRequestSchema.safeParse(input);
  if (!parsed.success) throw invalidInput(parsed.error.issues);
  await assertAccountActive(uid);

  const { query, type } = parsed.data;
  const words = toSearchText(query).split(" ").filter(Boolean);
  const countMatches = (name: string) => words.filter((word) => toSearchText(name).includes(word)).length;

  const builtIn = EXERCISES.map(({ id, ...exercise }) => ({ exerciseId: id, ...exercise }));
  const custom = await getCustomExercises(uid);

  return [...custom, ...builtIn]
    .filter((exercise) => !type || exercise.type === type)
    .map((exercise) => ({ exercise, matches: countMatches(exercise.name) }))
    .filter(({ matches }) => matches > 0)
    // Shorter names first, so "bench press" returns Bench Press before its variations.
    .sort((a, b) => b.matches - a.matches || a.exercise.name.length - b.exercise.name.length)
    .slice(0, MAX_SEARCH_RESULTS)
    .map(({ exercise }) => exercise);
}

/** Saves a workout designed by an AI assistant as a new template. Never overwrites an existing one. */
export async function createAiTemplate(uid: string, input: unknown): Promise<SaveAsTemplateResponse> {
  const parsed = createAiTemplateRequestSchema.safeParse(input);
  if (!parsed.success) throw invalidInput(parsed.error.issues);
  await assertAccountActive(uid);

  const { name, workoutType, notes, exercises } = parsed.data;
  const customExercises = await getCustomExercisesUsedBy(uid, exercises);

  return handleSaveAsTemplate(uid, {
    id: `${randomUUID()}-template`,
    name,
    workoutType,
    notes,
    exercises: exercises.map((exercise) => toTemplateExercise(exercise, customExercises)),
  });
}

/** Changes a saved template. Everything the assistant leaves out stays as it was. */
export async function editAiTemplate(uid: string, input: unknown) {
  const parsed = editAiTemplateRequestSchema.safeParse(input);
  if (!parsed.success) throw invalidInput(parsed.error.issues);
  await assertAllowed(uid, "canEditTemplates");

  const { templateId, lastSavedAt, name, workoutType, notes, exercises } = parsed.data;
  if ([name, workoutType, notes, exercises].every((change) => change === undefined)) {
    throw new HttpsError("invalid-argument", "Include at least one change.");
  }
  const newExercises = exercises?.filter((exercise) => "exerciseId" in exercise) ?? [];
  const customExercises = await getCustomExercisesUsedBy(uid, newExercises);

  return db.runTransaction(async (tx) => {
    const user = await getUserByUid(tx, uid);
    const template = await getTemplate(tx, templateId) as Template | undefined;
    if (!user.exists || template?.uid !== uid) {
      throw new HttpsError("not-found", "Template not found. List the user's templates to get its templateId.");
    }
    if (new Date(lastSavedAt).toISOString() !== getLastSavedAt(template)) {
      throw new HttpsError("failed-precondition", "This template changed after you read it. List the templates again.");
    }

    const now = Timestamp.now();
    const changes = {
      ...(name !== undefined && { name }),
      ...(workoutType !== undefined && { workoutType }),
      ...(notes !== undefined && { notes }),
      ...(exercises && { exercises: applyExerciseChanges(template.exercises, exercises, customExercises) }),
      // The app lists templates by completedAt, so an edited one moves to the top, as it does when saved in the app.
      completedAt: now,
      updatedAt: now,
    };
    const edited: Template = { ...template, ...changes };

    if (name !== undefined || workoutType !== undefined) {
      const templates = await tx.get(db.collection("templates").where("uid", "==", uid));
      const isTaken = templates.docs.some((doc) => doc.id !== templateId && hasSameName(doc.data() as Template, edited));
      if (isTaken) {
        throw new HttpsError("already-exists", "Another template already has this name and workout type.");
      }
    }

    tx.update(db.doc(`templates/${templateId}`), changes);
    // Saving a template also updates the user, so two saves cannot take the same name at once.
    tx.update(user.ref, { updatedAt: now });
    return { template: toReadableTemplate(edited) };
  });
}

function hasSameName(a: Template, b: Template): boolean {
  const getKey = ({ name, workoutType }: Template) => `${workoutType ?? "other"}:${name?.trim().toLowerCase()}`;
  return getKey(a) === getKey(b);
}

function applyExerciseChanges(
  current: Exercise[],
  requested: (KeptTemplateExercise | AiTemplateExercise)[],
  customExercises: AvailableExercise[],
): Exercise[] {
  const remaining = new Map(current.map((exercise) => [exercise.id, exercise]));

  const exercises = requested.map((exercise) => {
    if (!("templateExerciseId" in exercise)) return toTemplateExercise(exercise, customExercises);

    const { templateExerciseId } = exercise;
    const kept = remaining.get(templateExerciseId);
    if (!kept) {
      throw new HttpsError(
        "invalid-argument",
        `templateExerciseId "${templateExerciseId}" is not in this template, or was used twice.`,
      );
    }
    remaining.delete(templateExerciseId);
    return adjustExercise(kept, exercise);
  });

  const [issue] = getSupersetValidationIssues(exercises);
  if (issue) {
    throw new HttpsError(
      "invalid-argument",
      `${issue.message} Keep the superset's exercises together with equal sets, or ask the user to change it in the app.`,
    );
  }
  return exercises;
}

function adjustExercise(current: Exercise, { sets, restSeconds, notes }: KeptTemplateExercise): Exercise {
  const { name, metricType } = current;
  // Assistants cannot see calorie targets, so replacing these sets would erase them.
  if (sets && !SET_VALUES_BY_METRIC[metricType]) {
    throw new HttpsError("invalid-argument", `The sets of ${name} can only be changed in the app.`);
  }
  if (restSeconds !== undefined && (current.supersetId || metricType === "completion")) {
    throw new HttpsError("invalid-argument", `The rest time of ${name} can only be changed in the app.`);
  }

  const adjusted: Exercise = {
    ...current,
    ...(sets && { sets: sets.map((set) => toTemplateSet(set, metricType, name)) }),
    ...(restSeconds !== undefined && { restSeconds }),
    ...(notes && { notes }),
  };
  if (notes === "") delete adjusted.notes;
  return adjusted;
}

/** Skips the database read when a workout only uses built-in exercises. */
async function getCustomExercisesUsedBy(uid: string, exercises: AiTemplateExercise[]): Promise<AvailableExercise[]> {
  return exercises.some(({ exerciseId }) => exerciseId.startsWith("custom:")) ? getCustomExercises(uid) : [];
}

async function getCustomExercises(uid: string): Promise<AvailableExercise[]> {
  const snapshot = await db.collection(`users/${uid}/customExercises`).get();
  return snapshot.docs.map((doc) => {
    const { name, type, metricType, mainMuscles } = customExerciseSchema.parse({ ...doc.data(), id: doc.id });
    return {
      exerciseId: toCustomExerciseId(doc.id),
      name,
      type,
      metricTypes: [metricType],
      defaultMetricType: metricType,
      ...(mainMuscles?.length && { mainMuscles }),
    };
  });
}

function toTemplateExercise(input: AiTemplateExercise, customExercises: AvailableExercise[]): Exercise {
  const { exerciseId, restSeconds, notes } = input;
  const exercise = getCatalogExercise(exerciseId) ??
    customExercises.find((customExercise) => customExercise.exerciseId === exerciseId);
  if (!exercise) {
    throw new HttpsError("invalid-argument", `Unknown exerciseId "${exerciseId}". Search for the exercise first.`);
  }

  const metricType = input.metricType ?? exercise.defaultMetricType;
  if (!exercise.metricTypes.includes(metricType)) {
    throw new HttpsError(
      "invalid-argument",
      `${exercise.name} cannot use ${metricType}. Use one of: ${exercise.metricTypes.join(", ")}.`,
    );
  }

  const sets = input.sets.map((set) => toTemplateSet(set, metricType, exercise.name));
  // A class or sport is one entry with no rest, however many sets the assistant sent.
  const isCompletionOnly = metricType === "completion";

  return {
    id: randomUUID(),
    exerciseId,
    name: exercise.name,
    metricType,
    ...getUnits(input, metricType),
    sets: isCompletionOnly ? sets.slice(0, 1) : sets,
    // Firestore rejects undefined, so leave out what was not provided.
    ...(restSeconds !== undefined && !isCompletionOnly && { restSeconds }),
    ...(notes && { notes }),
  };
}

function getUnits({ weightUnit, distanceUnit }: AiTemplateExercise, metricType: ExerciseMetricType) {
  const defaults = getDefaultUnits(metricType);
  switch (metricType) {
    case "weight_reps":
      return { units: weightUnit ?? defaults.units };
    case "weight_distance":
      return { units: weightUnit ?? defaults.units, distanceUnit: distanceUnit ?? defaults.distanceUnit };
    case "distance":
      return { units: distanceUnit ?? defaults.units };
    default:
      return defaults;
  }
}

function toTemplateSet(set: AiTemplateSet, metricType: ExerciseMetricType, exerciseName: string): ExerciseSet {
  const allowedValues = SET_VALUES_BY_METRIC[metricType] ?? [];
  const unexpectedValue = (Object.keys(set) as SetValue[])
    .find((value) => set[value] !== undefined && !allowedValues.includes(value));
  if (unexpectedValue) {
    throw new HttpsError(
      "invalid-argument",
      `${exerciseName} uses ${metricType}, so its sets cannot include ${unexpectedValue}.`,
    );
  }

  const { distance, ...values } = set;
  // Despite its name, distanceMiles holds the distance in the exercise's own unit.
  return { id: randomUUID(), ...values, ...(distance !== undefined && { distanceMiles: distance }) };
}

/** Lowercases and treats hyphens as spaces, so "pull up" finds "Pull-Up". */
function toSearchText(text: string): string {
  return text.toLowerCase().replace(/['’]/g, "").replace(/[-\s]+/g, " ").trim();
}

/** Names each invalid field so the AI assistant can correct its request. */
function invalidInput(issues: { path: PropertyKey[]; message: string }[]): HttpsError {
  const details = issues.map(({ path, message }) => `${path.map(String).join(".") || "input"}: ${message}`);
  return new HttpsError("invalid-argument", details.join("; "));
}
