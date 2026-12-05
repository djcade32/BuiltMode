import { db, functions } from "@/lib/firebase";
import { Milestone, milestoneRequestSchema, milestoneSchema } from "@/packages/shared/src/schemas/milestone";
import { collection, getDocs, query, where } from "firebase/firestore";
import { httpsCallable } from "firebase/functions";

export async function getMilestones(uid: string): Promise<Milestone[]> {
  if (!uid) return [];
  const snapshot = await getDocs(
    query(collection(db, "users", uid, "milestones"), where("expiresAt", ">", Date.now())),
  );
  return snapshot.docs.flatMap((doc) => {
    const parsed = milestoneSchema.safeParse({ ...doc.data(), id: doc.id });
    return parsed.success ? [parsed.data] : [];
  });
}

export async function updateMilestone(id: string, action: "share" | "dismiss") {
  const call = httpsCallable<{ id: string }, { success: boolean; feedItemId: string | null }>(
    functions,
    action === "share" ? "shareMilestone" : "dismissMilestone",
  );
  const result = await call(milestoneRequestSchema.parse({ id }));
  if (!result.data.success) throw new Error("Unable to update milestone.");
  return result.data;
}
