import { db, functions } from "@/lib/firebase";
import { Milestone, milestoneRequestSchema, milestoneSchema, MilestoneSharingPreference, milestoneSharingPreferenceSchema, updateMilestoneSharingRequestSchema } from "@/packages/shared/src/schemas/milestone";
import { collection, doc, documentId, getDocFromServer, getDocs, limit, orderBy, query, startAfter, where } from "firebase/firestore";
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
  const call = httpsCallable<{ id: string }, { success: boolean; feedItemId: string | null; sharedVia?: "manual" | "automatic" }>(
    functions,
    action === "share" ? "shareMilestone" : "dismissMilestone",
  );
  const result = await call(milestoneRequestSchema.parse({ id }));
  if (!result.data.success) throw new Error("Unable to update milestone.");
  return result.data;
}

export async function getMilestoneSharingPreference(uid: string): Promise<MilestoneSharingPreference> {
  if (!uid) throw new Error("Sign in to manage milestone sharing.");
  const snapshot = await getDocFromServer(doc(db, "users", uid, "milestoneSettings", "sharing"));
  return snapshot.exists()
    ? milestoneSharingPreferenceSchema.parse(snapshot.data())
    : { enabled: false, enabledAt: null };
}

export async function setMilestoneSharingPreference(enabled: boolean): Promise<MilestoneSharingPreference> {
  const call = httpsCallable<{ enabled: boolean }, MilestoneSharingPreference>(functions, "updateMilestoneSharing");
  const result = await call(updateMilestoneSharingRequestSchema.parse({ enabled }));
  return milestoneSharingPreferenceSchema.parse(result.data);
}

export type MilestoneHistoryCursor = { achievedAt: number; id: string };
export type MilestoneHistoryPage = { items: Milestone[]; nextCursor: MilestoneHistoryCursor | null };

export async function getMilestoneHistory(
  uid: string, pageSize = 20, cursor: MilestoneHistoryCursor | null = null,
): Promise<MilestoneHistoryPage> {
  if (!uid) return { items: [], nextCursor: null };
  const size = Math.max(1, Math.min(50, pageSize));
  const snapshot = await getDocs(query(
    collection(db, "users", uid, "milestones"),
    orderBy("achievedAt", "desc"), orderBy(documentId(), "desc"),
    ...(cursor ? [startAfter(cursor.achievedAt, cursor.id)] : []),
    limit(size + 1),
  ));
  const documents = snapshot.docs.slice(0, size);
  const items = documents.map((document) => milestoneSchema.parse({ ...document.data(), id: document.id }));
  const last = items[items.length - 1];
  return {
    items,
    nextCursor: snapshot.docs.length > size && last ? { achievedAt: last.achievedAt, id: last.id } : null,
  };
}

export async function getWorkoutMilestones(uid: string, sessionId: string): Promise<Milestone[]> {
  if (!uid || !sessionId) return [];
  const snapshot = await getDocs(query(
    collection(db, "users", uid, "milestones"), where("workoutSessionId", "==", sessionId),
  ));
  return snapshot.docs.map((document) => milestoneSchema.parse({ ...document.data(), id: document.id }));
}
