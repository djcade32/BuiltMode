import { deleteCustomExerciseRequestSchema, customExerciseSchema, saveCustomExerciseRequestSchema, CustomExercise } from "@builtmode/shared/schemas/custom-exercise";
import { createHash } from "node:crypto";
import { Timestamp } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/v2/https";
import { db } from "../lib/firebaseAdmin.js";
import { assertAccountActive } from "../services/accountDeletionGuard.js";

export async function handleSaveCustomExercise(uid: string, input: unknown): Promise<CustomExercise> {
  if (!uid) throw new HttpsError("unauthenticated", "User must be signed in.");
  const parsed = saveCustomExerciseRequestSchema.safeParse(input);
  if (!parsed.success) throw new HttpsError("invalid-argument", "Enter a name up to 100 characters and valid exercise types.");
  const exercise = parsed.data;
  // A deterministic identity also deduplicates concurrent saves and network retries.
  const id = createHash("sha256").update(JSON.stringify([
    exercise.type, exercise.metricType, exercise.name.toLowerCase(),
  ])).digest("hex");
  const ref = db.doc(`users/${uid}/customExercises/${id}`);
  return db.runTransaction(async (tx) => {
    await assertAccountActive(uid, tx);
    const user = await tx.get(db.doc(`users/${uid}`));
    if (!user.exists) throw new HttpsError("not-found", "User not found.");
    const existing = await tx.get(ref);
    if (existing.exists) {
      const current = customExerciseSchema.parse({ ...existing.data(), id });
      // Older apps don't send muscles, so saving from one must not erase them.
      if (!exercise.mainMuscles) return current;
      tx.update(ref, { mainMuscles: exercise.mainMuscles });
      return { ...current, mainMuscles: exercise.mainMuscles };
    }
    const saved = { ...exercise, id };
    tx.create(ref, { ...saved, createdAt: Timestamp.now() });
    return saved;
  });
}


export async function handleDeleteCustomExercise(uid: string, input: unknown): Promise<{ success: true }> {
  if (!uid) throw new HttpsError("unauthenticated", "User must be signed in.");
  const parsed = deleteCustomExerciseRequestSchema.safeParse(input);
  if (!parsed.success) throw new HttpsError("invalid-argument", "Invalid saved exercise ID.");
  return db.runTransaction(async (tx) => {
    await assertAccountActive(uid, tx);
    const user = await tx.get(db.doc(`users/${uid}`));
    if (!user.exists) throw new HttpsError("not-found", "User not found.");
    // The authenticated UID supplies the path; callers cannot choose another owner.
    // Deleting a missing definition succeeds, so retrying after a lost response is safe.
    tx.delete(db.doc(`users/${uid}/customExercises/${parsed.data.id}`));
    return { success: true as const };
  });
}
