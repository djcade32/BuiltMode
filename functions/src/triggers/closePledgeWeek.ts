import { Timestamp } from "firebase-admin/firestore";
import { onDocumentUpdated } from "firebase-functions/v2/firestore";
import { closePledgeWeeks } from "../services/crewPledges.js";

/** When a member's week closes, updates their pledges and finishes any that just ended. */
export const closePledgeWeek = onDocumentUpdated({
  document: "userWeekAggregates/{aggregateId}", region: "us-central1", retry: true,
}, async (event) => {
  const before = event.data?.before.data();
  const after = event.data?.after.data();
  // Only the moment a week is finalized matters.
  if (!after || before?.finalizedAt || !after.finalizedAt) return;
  await closePledgeWeeks(after.uid, after.weekId, after.isDeloadWeek ?? false, Timestamp.now());
});
