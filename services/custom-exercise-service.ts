import { db, functions } from "@/lib/firebase";
import { customExerciseSchema, saveCustomExerciseRequestSchema, CustomExercise, SaveCustomExerciseRequest } from "@/packages/shared/src/schemas/custom-exercise";
import { collection, getDocs } from "firebase/firestore";
import { httpsCallable } from "firebase/functions";

export async function getCustomExercises(uid: string): Promise<CustomExercise[]> {
  if (!uid) throw new Error("Sign in to load saved exercises.");
  const snapshot = await getDocs(collection(db, "users", uid, "customExercises"));
  return snapshot.docs.flatMap((doc) => {
    const parsed = customExerciseSchema.safeParse({ ...doc.data(), id: doc.id });
    return parsed.success ? [parsed.data] : [];
  });
}

export async function saveCustomExercise(input: SaveCustomExerciseRequest): Promise<CustomExercise> {
  const payload = saveCustomExerciseRequestSchema.parse(input);
  const save = httpsCallable<SaveCustomExerciseRequest, CustomExercise>(functions, "saveCustomExercise");
  return customExerciseSchema.parse((await save(payload)).data);
}
