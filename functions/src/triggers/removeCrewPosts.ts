import type { Crew } from "@builtmode/shared/types/crew";
import { onDocumentWritten } from "firebase-functions/v2/firestore";
import { db } from "../lib/firebaseAdmin.js";
import { deletePledges } from "../services/crewPledges.js";

/**
 * Removes a crew's posts from the feeds of people who left, and the posts themselves
 * once the crew is deleted. Someone who left also takes their pledges with them. Watching
 * the crew covers every way out: leaving, being removed, ending a friendship and deleting
 * an account.
 */
export async function removePostsAfterCrewChange(crewId: string, before: Crew | undefined, after: Crew | undefined): Promise<void> {
  const departedUids = (before?.memberUids ?? []).filter((uid) => !after?.memberUids.includes(uid));
  for (const uid of departedUids) {
    const posts = await db.collection(`userFeeds/${uid}/items`).where("actorUid", "==", crewId).get();
    await Promise.all(posts.docs.map((post) => post.ref.delete()));
    await deletePledges(crewId, uid, before!.memberUids);
  }
  if (after) return;
  const posts = await db.collection("feedItems").where("actorUid", "==", crewId).get();
  // Also deletes each post's respects.
  await Promise.all(posts.docs.map((post) => db.recursiveDelete(post.ref)));
}

export const removeCrewPosts = onDocumentWritten({
  document: "crews/{crewId}", region: "us-central1", retry: true,
}, async (event) => {
  await removePostsAfterCrewChange(
    event.params.crewId,
    event.data?.before.data() as Crew | undefined,
    event.data?.after.data() as Crew | undefined,
  );
});
