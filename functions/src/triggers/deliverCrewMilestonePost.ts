import type { Crew } from "@builtmode/shared/types/crew";
import { isCrewPost } from "@builtmode/shared/types/social";
import { onDocumentCreated } from "firebase-functions/v2/firestore";
import { db } from "../lib/firebaseAdmin.js";
import { isAccountDeleting } from "../services/accountDeletionGuard.js";

/** Copies a crew post (a milestone or a kept pledge) to the feed of everyone in the crew. */
export async function deliverToCrewMembers(feedItemId: string): Promise<void> {
  const postRef = db.doc(`feedItems/${feedItemId}`);
  const post = (await postRef.get()).data();
  if (!post || !isCrewPost(post.type)) return;
  const crewRef = db.doc(`crews/${post.actorUid}`);
  const memberUids = ((await crewRef.get()).data() as Crew | undefined)?.memberUids ?? [];

  for (const uid of memberUids) {
    await db.runTransaction(async (tx) => {
      // Check again in case they left, or the crew was deleted, since the list was read.
      const crew = (await tx.get(crewRef)).data() as Crew | undefined;
      if (!crew?.memberUids.includes(uid) || await isAccountDeleting(uid, tx)) return;
      tx.set(db.doc(`userFeeds/${uid}/items/${feedItemId}`), post);
    });
  }
}

export const deliverCrewMilestonePost = onDocumentCreated({
  document: "feedItems/{feedItemId}", region: "us-central1", retry: true,
}, async (event) => {
  if (isCrewPost(event.data?.get("type"))) await deliverToCrewMembers(event.params.feedItemId);
});
