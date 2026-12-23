/// <reference types="jest" />
import { Timestamp } from "firebase-admin/firestore";
import { createAiTemplate, searchExercises } from "../../functions/aiTemplate";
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
    const saved = await handleSaveCustomExercise(UID, { name: "Zercher Wobble", type: "strength", metricType: "duration" });

    expect(await searchExercises(UID, { query: "zercher wobble" })).toContainEqual({
      exerciseId: `custom:${saved.id}`,
      name: "Zercher Wobble",
      type: "strength",
      metricTypes: ["duration"],
      defaultMetricType: "duration",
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
