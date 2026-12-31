/// <reference types="jest" />
import { handleDeleteCustomExercise, handleSaveCustomExercise } from "../../functions/customExercise.js";
import { db } from "../../lib/firebaseAdmin.js";

// These tests must never target production.
if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.GCLOUD_PROJECT?.startsWith("demo-")) {
  throw new Error("Custom exercise tests require a demo project and Firestore emulator.");
}
const uid = "custom-exercise-test-owner";
const other = "custom-exercise-test-other";
const input = { name: "Custom Carry", type: "conditioning", metricType: "distance" };
const clean = async () => {
  for (const id of [uid, other]) {
    await db.recursiveDelete(db.doc(`users/${id}`));
    await db.doc(`accountDeletions/${id}`).delete();
  }
};
beforeEach(async () => { await clean(); await db.doc(`users/${uid}`).set({ uid }); });
afterAll(async () => { await clean(); await db.terminate(); });
test("persists the definition and returns the same record for normalized duplicates", async () => {
  const first = await handleSaveCustomExercise(uid, input);
  const duplicate = await handleSaveCustomExercise(uid, { ...input, name: "  CUSTOM   CARRY  " });
  expect(duplicate).toEqual(first);
  const snapshot = await db.collection(`users/${uid}/customExercises`).get();
  expect(snapshot.size).toBe(1);
  expect(snapshot.docs[0].data()).toMatchObject({ ...first, createdAt: expect.anything() });
  expect(snapshot.docs[0].get("sets")).toBeUndefined();
});
test("saving again updates the muscles, and leaving them out keeps them", async () => {
  const first = await handleSaveCustomExercise(uid, { ...input, mainMuscles: ["forearms"] });
  expect(first.mainMuscles).toEqual(["forearms"]);

  const updated = await handleSaveCustomExercise(uid, { ...input, mainMuscles: ["forearms", "core"] });
  expect(updated).toEqual({ ...first, mainMuscles: ["forearms", "core"] });
  // As an older app would send it.
  expect(await handleSaveCustomExercise(uid, input)).toEqual(updated);
  const snapshot = await db.collection(`users/${uid}/customExercises`).get();
  expect(snapshot.docs.map((doc) => doc.get("mainMuscles"))).toEqual([["forearms", "core"]]);

  expect((await handleSaveCustomExercise(uid, { ...input, mainMuscles: [] })).mainMuscles).toEqual([]);
});
test("saves a recovery exercise and rejects unknown types", async () => {
  const saved = await handleSaveCustomExercise(uid, { name: "Massage Gun", type: "recovery", metricType: "completion" });
  expect(saved).toMatchObject({ name: "Massage Gun", type: "recovery" });
  await expect(handleSaveCustomExercise(uid, { ...input, type: "mixed" })).rejects.toMatchObject({ code: "invalid-argument" });
});
test("rejects unknown, repeated or too many muscles", async () => {
  for (const mainMuscles of [["neck"], ["core", "core"], ["core", "back", "chest", "quads"]]) {
    await expect(handleSaveCustomExercise(uid, { ...input, mainMuscles })).rejects.toMatchObject({ code: "invalid-argument" });
  }
});
test("concurrent requests create one reusable definition", async () => {
  const results = await Promise.all([handleSaveCustomExercise(uid, input), handleSaveCustomExercise(uid, input)]);
  expect(results[0].id).toBe(results[1].id);
  expect((await db.collection(`users/${uid}/customExercises`).get()).size).toBe(1);
});
test("different categories, metrics, and accounts have independent definitions", async () => {
  await db.doc(`users/${other}`).set({ uid: other });
  await handleSaveCustomExercise(uid, input);
  await handleSaveCustomExercise(uid, { ...input, type: "cardio" });
  await handleSaveCustomExercise(uid, { ...input, metricType: "duration" });
  await handleSaveCustomExercise(other, input);
  expect((await db.collection(`users/${uid}/customExercises`).get()).size).toBe(3);
  expect((await db.collection(`users/${other}/customExercises`).get()).size).toBe(1);
});
test("rejects unauthenticated, missing, or deleting accounts", async () => {
  await expect(handleSaveCustomExercise("", input)).rejects.toMatchObject({ code: "unauthenticated" });
  await expect(handleSaveCustomExercise(other, input)).rejects.toMatchObject({ code: "not-found" });
  await db.doc(`accountDeletions/${uid}`).set({ uid });
  await expect(handleSaveCustomExercise(uid, input)).rejects.toMatchObject({ code: "failed-precondition" });
  expect((await db.collection(`users/${uid}/customExercises`).get()).empty).toBe(true);
});
test.each([{ name: " " }, { name: "x".repeat(101) }, { type: "other" }, { metricType: "invalid" }, { uid: other }])(
  "rejects invalid payload %j", async (change) => {
    await expect(handleSaveCustomExercise(uid, { ...input, ...change })).rejects.toMatchObject({ code: "invalid-argument" });
  },
);
test("the existing recursive user deletion also removes saved definitions", async () => {
  await handleSaveCustomExercise(uid, input);
  await db.recursiveDelete(db.doc(`users/${uid}`));
  expect((await db.collection(`users/${uid}/customExercises`).get()).empty).toBe(true);
});


test("deleting a definition is idempotent and leaves workouts and templates untouched", async () => {
  const saved = await handleSaveCustomExercise(uid, input);
  const workoutRef = db.doc("workouts/custom-exercise-delete-test");
  const templateRef = db.doc("templates/custom-exercise-delete-test");
  const historical = { uid, exercises: [{ id: "workout-exercise", name: saved.name, sets: [{ reps: 10 }] }] };
  try {
    await workoutRef.set(historical);
    await templateRef.set(historical);
    await expect(handleDeleteCustomExercise(uid, { id: saved.id })).resolves.toEqual({ success: true });
    await expect(handleDeleteCustomExercise(uid, { id: saved.id })).resolves.toEqual({ success: true });
    expect((await db.doc(`users/${uid}/customExercises/${saved.id}`).get()).exists).toBe(false);
    expect((await workoutRef.get()).data()).toEqual(historical);
    expect((await templateRef.get()).data()).toEqual(historical);
  } finally { await workoutRef.delete(); await templateRef.delete(); }
});
test("one owner cannot delete another owner's definition even with its ID", async () => {
  const saved = await handleSaveCustomExercise(uid, input);
  await db.doc(`users/${other}`).set({ uid: other });
  await handleDeleteCustomExercise(other, { id: saved.id });
  expect((await db.doc(`users/${uid}/customExercises/${saved.id}`).get()).exists).toBe(true);
  await expect(handleDeleteCustomExercise(other, { id: saved.id, uid })).rejects.toMatchObject({ code: "invalid-argument" });
});
test("deletion requires a valid payload and an active authenticated account", async () => {
  const saved = await handleSaveCustomExercise(uid, input);
  await expect(handleDeleteCustomExercise("", { id: saved.id })).rejects.toMatchObject({ code: "unauthenticated" });
  await expect(handleDeleteCustomExercise(other, { id: saved.id })).rejects.toMatchObject({ code: "not-found" });
  await expect(handleDeleteCustomExercise(uid, { id: "../other" })).rejects.toMatchObject({ code: "invalid-argument" });
  await db.doc(`accountDeletions/${uid}`).set({ uid });
  await expect(handleDeleteCustomExercise(uid, { id: saved.id })).rejects.toMatchObject({ code: "failed-precondition" });
  expect((await db.doc(`users/${uid}/customExercises/${saved.id}`).get()).exists).toBe(true);
});
