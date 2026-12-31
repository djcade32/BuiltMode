/// <reference types="jest" />
import { Timestamp } from "firebase-admin/firestore";
import { createAiTemplate, editAiTemplate, searchExercises } from "../../functions/aiTemplate";
import { listTemplates } from "../../functions/aiTraining";
import { handleSaveCustomExercise } from "../../functions/customExercise";
import { db } from "../../lib/firebaseAdmin.js";

const UID = "ai-template-user";
const OTHER_UID = "ai-template-other-user";

const pushDay = (overrides = {}) => ({
  name: "Push Day",
  workoutType: "strength",
  exercises: [{ exerciseId: "bench-press", sets: [{ reps: 8, weight: 60 }, { reps: 8 }] }],
  ...overrides,
});

const withExercise = (exercise: object) => pushDay({ exercises: [exercise] });

const getTemplates = async (uid = UID) =>
  (await db.collection("templates").where("uid", "==", uid).get()).docs.map((doc) => doc.data());

const clearTestData = async () => {
  for (const uid of [UID, OTHER_UID]) {
    const templates = await db.collection("templates").where("uid", "==", uid).get();
    await Promise.all(templates.docs.map((doc) => doc.ref.delete()));
    await db.recursiveDelete(db.doc(`users/${uid}`));
    await db.doc(`accountDeletions/${uid}`).delete();
    await db.doc(`aiConnections/${uid}`).delete();
  }
};

beforeEach(async () => {
  await clearTestData();
  for (const uid of [UID, OTHER_UID]) await db.doc(`users/${uid}`).set({ uid });
});
afterAll(clearTestData);

describe("searchExercises", () => {
  it("returns the closest match first and limits the results", async () => {
    const results = await searchExercises(UID, { query: "bench press" });

    expect(results[0]).toEqual({
      exerciseId: "bench-press",
      name: "Bench Press",
      type: "strength",
      metricTypes: ["weight_reps"],
      defaultMetricType: "weight_reps",
      mainMuscles: ["chest"],
      supportingMuscles: ["triceps", "shoulders"],
    });
    expect(results.length).toBeLessThanOrEqual(20);
  });

  it("ignores case and hyphens, and filters by type", async () => {
    expect((await searchExercises(UID, { query: "PULL-UPS" }))[0].exerciseId).toBe("pull-ups");
    const cardio = await searchExercises(UID, { query: "r", type: "cardio" });
    expect(cardio.length).toBeGreaterThan(0);
    expect(cardio.every(({ type }) => type === "cardio")).toBe(true);
  });

  it("finds only the user's own custom exercises", async () => {
    const saved = await handleSaveCustomExercise(UID, {
      name: "Zercher Wobble", type: "strength", metricType: "duration", mainMuscles: ["quads"],
    });

    expect(await searchExercises(UID, { query: "zercher wobble" })).toContainEqual({
      exerciseId: `custom:${saved.id}`,
      name: "Zercher Wobble",
      type: "strength",
      metricTypes: ["duration"],
      defaultMetricType: "duration",
      mainMuscles: ["quads"],
    });
    const otherResults = await searchExercises(OTHER_UID, { query: "zercher wobble" });
    expect(otherResults.some(({ name }) => name === "Zercher Wobble")).toBe(false);
  });

  it("rejects an empty query", async () => {
    await expect(searchExercises(UID, { query: " " })).rejects.toMatchObject({ code: "invalid-argument" });
  });
});

describe("createAiTemplate", () => {
  it("saves a template in the format the app reads", async () => {
    const result = await createAiTemplate(UID, withExercise({
      exerciseId: "bench-press", weightUnit: "kg", restSeconds: 90, notes: "Pause reps", sets: [{ reps: 8, weight: 60 }, { reps: 8 }],
    }));

    const [template] = await getTemplates();
    expect(template).toMatchObject({
      id: result.id,
      uid: UID,
      name: "Push Day",
      workoutType: "strength",
      notes: "",
      exercises: [{
        exerciseId: "bench-press",
        name: "Bench Press",
        metricType: "weight_reps",
        units: "kg",
        restSeconds: 90,
        notes: "Pause reps",
        sets: [{ reps: 8, weight: 60 }, { reps: 8 }],
      }],
    });
    const [{ id, sets }] = template.exercises;
    expect(new Set([id, ...sets.map((set: { id: string }) => set.id)]).size).toBe(3);
  });

  it("stores distances and units for weight and distance exercises", async () => {
    await createAiTemplate(UID, withExercise({
      exerciseId: "sled-push", metricType: "weight_distance", distanceUnit: "m", sets: [{ weight: 90, distance: 20 }],
    }));

    const [template] = await getTemplates();
    expect(template.exercises[0]).toMatchObject({
      units: "lbs", distanceUnit: "m", sets: [{ weight: 90, distanceMiles: 20 }],
    });
  });

  it("uses the user's custom exercises but not another user's", async () => {
    const saved = await handleSaveCustomExercise(UID, { name: "Zercher Wobble", type: "strength", metricType: "duration" });
    const workout = withExercise({ exerciseId: `custom:${saved.id}`, sets: [{ durationSec: 45 }] });

    await createAiTemplate(UID, workout);
    expect((await getTemplates())[0].exercises[0]).toMatchObject({
      exerciseId: `custom:${saved.id}`, name: "Zercher Wobble", metricType: "duration", units: null,
    });
    await expect(createAiTemplate(OTHER_UID, workout)).rejects.toMatchObject({ code: "invalid-argument" });
  });

  it("saves a completion-only activity as one entry with no rest", async () => {
    const saved = await handleSaveCustomExercise(UID, { name: "Yoga Class", type: "conditioning", metricType: "completion" });
    await createAiTemplate(UID, withExercise({ exerciseId: `custom:${saved.id}`, restSeconds: 60, sets: [{}, {}, {}] }));

    const [exercise] = (await getTemplates())[0].exercises;
    expect(exercise).toMatchObject({ name: "Yoga Class", metricType: "completion", units: null });
    expect(exercise.sets).toEqual([{ id: expect.any(String) }]);
    expect(exercise).not.toHaveProperty("restSeconds");
  });

  it.each([
    ["an unknown exercise", withExercise({ exerciseId: "made-up", sets: [{ reps: 8 }] }), "made-up"],
    ["a metric the exercise does not support", withExercise({ exerciseId: "bench-press", metricType: "distance", sets: [{ distance: 1 }] }), "weight_reps"],
    ["a value the metric does not use", withExercise({ exerciseId: "bench-press", sets: [{ durationSec: 30 }] }), "durationSec"],
    ["a misspelled field", withExercise({ exerciseId: "bench-press", sets: [{ rep: 8 }] }), "exercises.0.sets.0"],
    ["no exercises", pushDay({ exercises: [] }), "exercises"],
    ["too many exercises", pushDay({ exercises: Array(31).fill(pushDay().exercises[0]) }), "exercises"],
    ["too many sets", withExercise({ exerciseId: "bench-press", sets: Array(21).fill({ reps: 8 }) }), "exercises.0.sets"],
  ])("rejects %s without saving", async (_case, workout, message) => {
    await expect(createAiTemplate(UID, workout)).rejects.toMatchObject({
      code: "invalid-argument", message: expect.stringContaining(message),
    });
    expect(await getTemplates()).toHaveLength(0);
  });

  it("does not overwrite a template with the same name", async () => {
    const { id } = await createAiTemplate(UID, pushDay());

    await expect(createAiTemplate(UID, pushDay({ name: "push day" }))).rejects.toMatchObject({ code: "already-exists" });
    expect((await getTemplates()).map((template) => template.id)).toEqual([id]);
  });

  it("rejects deleted accounts and accounts being deleted", async () => {
    await db.doc(`users/${OTHER_UID}`).delete();
    await expect(createAiTemplate(OTHER_UID, pushDay())).rejects.toMatchObject({ code: "not-found" });

    await db.doc(`accountDeletions/${UID}`).set({ requestedAt: Timestamp.now() });
    await expect(createAiTemplate(UID, pushDay())).rejects.toMatchObject({ code: "failed-precondition" });
    await expect(searchExercises(UID, { query: "squat" })).rejects.toMatchObject({ code: "failed-precondition" });
  });
});

describe("editAiTemplate", () => {
  const TEMPLATE_ID = "ai-edit-template";
  const SAVED_AT = Timestamp.fromDate(new Date("2026-12-01T12:00:00Z"));
  const lastSavedAt = SAVED_AT.toDate().toISOString();

  // Includes a superset and calorie targets, which assistants cannot create or see.
  const row = {
    id: "row", exerciseId: "barbell-row", name: "Barbell Row", metricType: "weight_reps", units: "kg", restSeconds: 90,
    notes: "Flat back", sets: [{ id: "r1", reps: 8, weight: 60 }],
  };
  const curl = {
    id: "curl", exerciseId: "cable-curl", name: "Cable Curl", metricType: "weight_reps", units: "lbs",
    supersetId: "s1", supersetRestSeconds: 60, sets: [{ id: "c1", reps: 12 }],
  };
  const pushdown = { ...curl, id: "pushdown", exerciseId: "tricep-pushdown", name: "Tricep Pushdown", sets: [{ id: "p1", reps: 12 }] };
  const bike = {
    id: "bike", exerciseId: "assault-bike", name: "Assault Bike", metricType: "calories", units: null,
    sets: [{ id: "b1", calories: 20 }],
  };
  const original = [row, curl, pushdown, bike];
  const keep = (...ids: string[]) => ids.map((templateExerciseId) => ({ templateExerciseId }));

  const saveTemplate = (id: string, overrides = {}) => db.doc(`templates/${id}`).set({
    id, uid: UID, name: "Pull Day", workoutType: "strength", notes: "Go steady", exercises: original,
    createdAt: SAVED_AT, completedAt: SAVED_AT, updatedAt: SAVED_AT, ...overrides,
  });
  const getTemplate = async () => (await db.doc(`templates/${TEMPLATE_ID}`).get()).data()!;
  const edit = (changes: object, uid = UID) => editAiTemplate(uid, { templateId: TEMPLATE_ID, lastSavedAt, ...changes });
  const allowEditing = (uid: string, canEditTemplates = true) =>
    db.doc(`aiConnections/${uid}`).set({ uid, canReadTraining: true, canEditTemplates });

  beforeEach(async () => {
    await saveTemplate(TEMPLATE_ID);
    await allowEditing(UID);
    await allowEditing(OTHER_UID);
  });

  it("changes only the fields it is given", async () => {
    await edit({ name: "Back Day" });

    const { updatedAt, completedAt, ...template } = await getTemplate();
    expect(template).toEqual({
      id: TEMPLATE_ID, uid: UID, name: "Back Day", workoutType: "strength", notes: "Go steady",
      exercises: original, createdAt: SAVED_AT,
    });
    expect(updatedAt.toMillis()).toBeGreaterThan(SAVED_AT.toMillis());
    expect(completedAt).toEqual(updatedAt);
  });

  it("keeps the days the user set for the template", async () => {
    await saveTemplate(TEMPLATE_ID, { weekdays: [1, 4] });
    await edit({ name: "Back Day", exercises: keep("row") });
    expect((await getTemplate()).weekdays).toEqual([1, 4]);
  });

  it("swaps, adjusts, reorders and removes exercises while keeping the rest exactly as they were", async () => {
    await edit({
      exercises: [
        ...keep("bike", "curl", "pushdown"),
        { exerciseId: "seated-cable-row", sets: [{ reps: 10 }] },
      ],
    });
    const { exercises } = await getTemplate();
    expect(exercises.slice(0, 3)).toEqual([bike, curl, pushdown]);
    expect(exercises[3]).toMatchObject({ name: "Seated Cable Row", sets: [{ reps: 10 }] });
  });

  it("changes an exercise's sets, rest and notes in its own units", async () => {
    await edit({
      exercises: [
        { templateExerciseId: "row", sets: [{ reps: 5, weight: 65 }, { reps: 5, weight: 65 }], restSeconds: 120, notes: "" },
        ...keep("curl", "pushdown", "bike"),
      ],
    });
    const [changed] = (await getTemplate()).exercises;
    const { notes: _notes, ...rowWithoutNotes } = row;
    expect(changed).toEqual({
      ...rowWithoutNotes, restSeconds: 120,
      sets: [{ id: expect.any(String), reps: 5, weight: 65 }, { id: expect.any(String), reps: 5, weight: 65 }],
    });
  });

  it("returns the saved time needed for the next edit", async () => {
    const { template } = await edit({ notes: "" });
    const { templates } = await listTemplates(UID, {});
    expect(templates).toEqual([template]);
    await expect(editAiTemplate(UID, {
      templateId: TEMPLATE_ID, lastSavedAt: template.lastSavedAt, name: "Back Day",
    })).resolves.toBeDefined();
  });

  it.each([
    ["splitting a superset", { exercises: keep("curl", "row", "pushdown") }, "adjacent"],
    ["removing half of a superset", { exercises: keep("row", "curl") }, "at least two"],
    ["uneven superset sets", { exercises: [{ templateExerciseId: "curl", sets: [{ reps: 8 }, { reps: 8 }] }, ...keep("pushdown")] }, "same nonzero number"],
    ["a superset's rest", { exercises: [{ templateExerciseId: "curl", restSeconds: 30 }, ...keep("pushdown")] }, "in the app"],
    ["hidden calorie targets", { exercises: [{ templateExerciseId: "bike", sets: [{}] }] }, "in the app"],
    ["an exercise from another template", { exercises: keep("made-up") }, "not in this template"],
    ["the same exercise twice", { exercises: keep("row", "row") }, "used twice"],
    ["a value the exercise does not use", { exercises: [{ templateExerciseId: "row", sets: [{ durationSec: 30 }] }] }, "durationSec"],
    ["removing every exercise", { exercises: [] }, "exercises"],
    ["no changes", {}, "at least one change"],
  ])("rejects %s without saving", async (_case, changes, message) => {
    await expect(edit(changes)).rejects.toMatchObject({
      code: "invalid-argument", message: expect.stringContaining(message),
    });
    expect(await getTemplate()).toMatchObject({ exercises: original, updatedAt: SAVED_AT });
  });

  it("does not overwrite a change made after the assistant read the template", async () => {
    await db.doc(`templates/${TEMPLATE_ID}`).update({ name: "Changed in the app", updatedAt: Timestamp.now() });
    await expect(edit({ name: "Back Day" })).rejects.toMatchObject({ code: "failed-precondition" });
    expect((await getTemplate()).name).toBe("Changed in the app");
  });

  it("saves only one of two edits made at the same time", async () => {
    const results = await Promise.allSettled([edit({ name: "One" }), edit({ name: "Two" })]);
    expect(results.map(({ status }) => status).sort()).toEqual(["fulfilled", "rejected"]);
  }, 60000);

  it("does not take another template's name", async () => {
    await saveTemplate("ai-edit-other", { name: "Leg Day" });
    await expect(edit({ name: "leg day " })).rejects.toMatchObject({ code: "already-exists" });
    await expect(edit({ name: "Leg Day", workoutType: "mixed" })).resolves.toBeDefined();
  });

  it("requires permission, ownership and an active account", async () => {
    await expect(edit({ name: "Mine" }, OTHER_UID)).rejects.toMatchObject({ code: "not-found" });
    await allowEditing(UID, false);
    await expect(edit({ name: "Back Day" })).rejects.toMatchObject({ code: "permission-denied" });
    await allowEditing(UID);
    await db.doc(`accountDeletions/${UID}`).set({ requestedAt: Timestamp.now() });
    await expect(edit({ name: "Back Day" })).rejects.toMatchObject({ code: "failed-precondition" });
    expect((await getTemplate()).name).toBe("Pull Day");
  });
});
