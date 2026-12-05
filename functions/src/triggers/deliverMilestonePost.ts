import { onDocumentCreated } from "firebase-functions/v2/firestore";
import { db } from "../lib/firebaseAdmin.js";
import { isAccountDeleting } from "../services/accountDeletionGuard.js";
import { isBlockedBetween } from "../functions/blocking.js";

export async function deliverMilestone(feedItemId: string) {
  const ref = db.doc(`feedItems/${feedItemId}`);
  const post = await ref.get();
  if (!post.exists || post.get("type") !== "week_streak_milestone") return;
  const uid = post.get("actorUid") as string;
  const friends = await db.collection(`users/${uid}/friends`).get();
  for (const friend of friends.docs) {
    const viewer = friend.id;
    await db.runTransaction(async (tx) => {
      if (await isAccountDeleting(uid, tx) || await isAccountDeleting(viewer, tx)) return;
      if (await isBlockedBetween(tx, uid, viewer)) return;
      const currentFriend = await tx.get(friend.ref);
      const currentPost = await tx.get(ref);
      if (!currentFriend.exists || !currentPost.exists) return;
      const destination = db.doc(`userFeeds/${viewer}/items/${feedItemId}`);
      if ((await tx.get(destination)).exists) return;
      tx.create(destination, currentPost.data()!);
    });
  }
}

// Firestore retries failed delivery independently of week finalization and sharing.
export const deliverMilestonePost = onDocumentCreated({
  document: "feedItems/{feedItemId}", region: "us-central1", retry: true,
}, async (event) => {
  if (event.data?.get("type") === "week_streak_milestone") await deliverMilestone(event.params.feedItemId);
});
