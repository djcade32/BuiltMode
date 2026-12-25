import { Exercise, getExerciseId, normalizeExerciseUnits } from "@builtmode/shared";
import {
  getExerciseProgressRequestSchema,
  getWeeklyProgressRequestSchema,
  listTemplatesRequestSchema,
  listWorkoutsRequestSchema,
} from "@builtmode/shared/schemas/aiTraining";
import { ExerciseRecord, ExerciseStats } from "@builtmode/shared/schemas/exerciseStats";
import { User, UserStats } from "@builtmode/shared/types/user";
import { ExerciseSet } from "@builtmode/shared/types/workout";
import { Timestamp } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/v2/https";
import { z } from "zod";
import { exerciseStatsRef } from "../firestore/exerciseStats.js";
import { db } from "../lib/firebaseAdmin.js";
import { assertAccountActive } from "../services/accountDeletionGuard.js";
import { Template } from "../types/template.js";
import { UserWeekAggregate, Workout } from "../types/workout.js";
import { subtractWeeks } from "../utils/time.js";
import { handleGetLocalDateKey, handleGetWeekId } from "../utils/weekId.js";

const MAX_TEMPLATES = 50;

const connectionRef = (uid: string) => db.doc(`aiConnections/${uid}`);

export type AiPermissions = { canReadTraining: boolean; canEditTemplates: boolean };

/** Saves what the user's AI assistants may do. The latest sign-in decides. */
export async function saveAiPermissions(uid: string, permissions: AiPermissions): Promise<void> {
  const { canReadTraining } = permissions;
  // An assistant has to read a template before it can edit it.
  const canEditTemplates = canReadTraining && permissions.canEditTemplates;
  // update() fails when the connection is gone, so this cannot bring back a deleted account's record.
  await connectionRef(uid).update({ canReadTraining, canEditTemplates });
}

/** The user's most recent workouts, newest first. */
export async function listWorkouts(uid: string, input: unknown) {
  const { limit, completedBefore } = parseInput(listWorkoutsRequestSchema, input);
  await assertCanReadTraining(uid);

  let query = db.collection("workouts").where("uid", "==", uid).orderBy("completedAt", "desc");
  if (completedBefore) query = query.where("completedAt", "<", Timestamp.fromDate(new Date(completedBefore)));

  const workouts = await query.limit(limit).get();
  return {
    workouts: workouts.docs
      .map((doc) => doc.data() as Workout)
      .filter(isCounted)
      .map((workout) => ({
        name: workout.name,
        workoutType: workout.workoutType,
        date: workout.localDateKey,
        completedAt: workout.completedAt.toDate().toISOString(),
        durationMinutes: Math.round(workout.duration / 60),
        notes: workout.notes || undefined,
        exercises: workout.exercises.map(toReadableExercise),
      })),
  };
}

/** One exercise's PRs and most recent sessions. */
export async function getExerciseProgress(uid: string, input: unknown) {
  const { exerciseId, sessions } = parseInput(getExerciseProgressRequestSchema, input);
  await assertCanReadTraining(uid);

  const [statsDoc, workouts, { homeTimezone }] = await Promise.all([
    exerciseStatsRef(uid, exerciseId).get(),
    db.collection("workouts")
      .where("uid", "==", uid)
      .where("exerciseIds", "array-contains", exerciseId)
      .orderBy("completedAt", "desc")
      .limit(sessions)
      .get(),
    getUser(uid),
  ]);
  const stats = statsDoc.data() as ExerciseStats | undefined;

  return {
    exerciseId,
    name: stats?.name,
    totalSessions: stats?.totalSessions ?? 0,
    personalRecords: Object.entries(stats?.records ?? {})
      .map(([type, record]) => toReadableRecord(type, record, homeTimezone)),
    recentSessions: workouts.docs
      .map((doc) => doc.data() as Workout)
      .filter(isCounted)
      .map((workout) => ({
        date: workout.localDateKey,
        // The same exercise can appear more than once in a workout.
        entries: workout.exercises
          .filter((exercise) => getExerciseId(exercise) === exerciseId)
          .map(toReadableExercise),
      })),
  };
}

/** How the user is doing against their weekly target, oldest week first. */
export async function getWeeklyProgress(uid: string, input: unknown) {
  const { weeks } = parseInput(getWeeklyProgressRequestSchema, input);
  await assertCanReadTraining(uid);

  const user = await getUser(uid);
  const currentWeekId = handleGetWeekId(new Date(), user.homeTimezone);
  const [statsDoc, weekDocs] = await Promise.all([
    db.doc(`userStats/${uid}`).get(),
    db.collection("userWeekAggregates")
      .where("uid", "==", uid)
      .where("weekId", ">=", subtractWeeks(currentWeekId, weeks - 1))
      .orderBy("weekId")
      .get(),
  ]);
  const stats = statsDoc.data() as UserStats | undefined;

  return {
    weeklyTargetDays: user.weeklyTargetDays,
    currentWeekStreak: stats?.currentWeekStreak ?? 0,
    bestWeekStreak: stats?.bestWeekStreak ?? 0,
    modeScore: stats?.modeScore ?? null,
    weeks: weekDocs.docs.map((doc) => doc.data() as UserWeekAggregate).map((week) => ({
      weekStartDate: week.weekId,
      isCurrentWeek: week.weekId === currentWeekId,
      isPracticeWeek: !week.isOfficialWeek,
      isDeloadWeek: week.isDeloadWeek,
      targetDays: week.weeklyTargetDays,
      activeDays: week.activeDaysThisWeek,
      metTarget: week.metTargetThisWeek,
    })),
  };
}

/** The user's saved templates, most recently saved first. */
export async function listTemplates(uid: string, input: unknown) {
  parseInput(listTemplatesRequestSchema, input);
  await assertCanReadTraining(uid);

  const templates = await db.collection("templates")
    .where("uid", "==", uid).orderBy("completedAt", "desc").limit(MAX_TEMPLATES).get();
  return {
    templates: templates.docs.map((doc) => toReadableTemplate(doc.data() as Template)),
  };
}

/** A template with the IDs and saved time an assistant needs to edit it. */
export function toReadableTemplate(template: Template) {
  return {
    templateId: template.id,
    lastSavedAt: getLastSavedAt(template),
    name: template.name,
    workoutType: template.workoutType,
    notes: template.notes || undefined,
    exercises: template.exercises.map((exercise) => ({
      templateExerciseId: exercise.id,
      ...toReadableExercise(exercise),
    })),
  };
}

export function getLastSavedAt({ updatedAt, completedAt }: Template): string {
  // Older templates may lack updatedAt.
  return (updatedAt ?? completedAt).toDate().toISOString();
}

const assertCanReadTraining = (uid: string) => assertAllowed(uid, "canReadTraining");

const PERMISSION_NAMES: Record<keyof AiPermissions, string> = {
  canReadTraining: "read their training",
  canEditTemplates: "edit their templates",
};

/** Rejects unless the user ticked this permission when they connected. */
export async function assertAllowed(uid: string, permission: keyof AiPermissions): Promise<void> {
  await assertAccountActive(uid);
  const connection = await connectionRef(uid).get();
  if (connection.get(permission) !== true) {
    const action = PERMISSION_NAMES[permission];
    throw new HttpsError(
      "permission-denied",
      `The user has not allowed AI assistants to ${action}. To allow it, they can disconnect BuiltMode in this ` +
        `assistant's settings, connect it again, and tick the box to let it ${action} when they sign in.`,
    );
  }
}

async function getUser(uid: string): Promise<User> {
  const user = await db.doc(`users/${uid}`).get();
  if (!user.exists) throw new HttpsError("not-found", "User not found.");
  return user.data() as User;
}

function parseInput<T extends z.ZodType>(schema: T, input: unknown): z.infer<T> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) throw new HttpsError("invalid-argument", z.prettifyError(parsed.error));
  return parsed.data;
}

const isCounted = (workout: Workout) => workout.status !== "voided";

/** Keeps only what an assistant needs. Fields are listed one by one so new ones are never shared by accident. */
function toReadableExercise(savedExercise: Exercise) {
  // Older workouts lack exercise-level units.
  const exercise = normalizeExerciseUnits(savedExercise);
  return {
    exerciseId: getExerciseId(exercise) ?? undefined,
    name: exercise.name,
    metricType: exercise.metricType,
    ...getReadableUnits(exercise),
    // Exercises with the same supersetId are performed together.
    supersetId: exercise.supersetId,
    restSeconds: exercise.supersetRestSeconds ?? exercise.restSeconds,
    notes: exercise.notes || undefined,
    sets: exercise.sets.map(toReadableSet),
  };
}

function toReadableRecord(type: string, record: ExerciseRecord, homeTimezone: string) {
  return {
    type,
    ...toReadableSet(record.set),
    ...getReadableUnits(record),
    date: handleGetLocalDateKey((record.achievedAt as Timestamp).toDate(), homeTimezone),
  };
}

/** `unit` is the weight unit for weight exercises and the distance unit for distance exercises. */
function getReadableUnits({ units, distanceUnit }: Pick<Exercise, "units" | "distanceUnit">) {
  return { unit: units ?? undefined, distanceUnit };
}

function toReadableSet(set: ExerciseSet) {
  return {
    reps: set.reps,
    weight: set.weight,
    durationSec: set.durationSec ?? set.timeSeconds,
    // Despite its name, distanceMiles holds the distance in the exercise's own unit.
    distance: set.distanceMiles,
    rpe: set.rpe,
  };
}
