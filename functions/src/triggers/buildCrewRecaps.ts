import { Timestamp } from "firebase-admin/firestore";
import { logger } from "firebase-functions";
import { onDocumentUpdated } from "firebase-functions/v2/firestore";
import { db } from "../lib/firebaseAdmin.js";
import { buildCrewRecap } from "../services/crewRecap.js";

/** When a member's week closes, builds the recap for each of their crews whose weeks have all closed. */
export async function buildRecapsForClosedWeek(uid: string, weekId: string, now: Timestamp): Promise<void> {
  const crews = await db.collection("crews").where("memberUids", "array-contains", uid).get();
  for (const crew of crews.docs) {
    try {
      await buildCrewRecap(crew.id, weekId, now);
    } catch (error) {
      // One crew's failure must not stop the others.
      logger.error("Crew recap build failed", { crewId: crew.id, weekId, error });
    }
  }
}

export const buildCrewRecaps = onDocumentUpdated({
  document: "userWeekAggregates/{aggregateId}", region: "us-central1", timeoutSeconds: 120,
}, async (event) => {
  const before = event.data?.before.data();
  const after = event.data?.after.data();
  // Only the moment a week is finalized matters.
  if (!after || before?.finalizedAt || !after.finalizedAt) return;
  await buildRecapsForClosedWeek(after.uid, after.weekId, Timestamp.now());
});
