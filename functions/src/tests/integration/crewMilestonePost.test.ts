/// <reference types="jest" />
import type { Crew } from "@builtmode/shared/types/crew";
import { Timestamp } from "firebase-admin/firestore";
import { handleRespectFeedPost } from "../../functions/social.js";
import { db } from "../../lib/firebaseAdmin.js";
import { getCrewMilestonePost } from "../../services/crewMilestones.js";
import { deliverToCrewMembers } from "../../triggers/deliverCrewMilestonePost.js";
import { removePostsAfterCrewChange } from "../../triggers/removeCrewPosts.js";
import { clearFirestore } from "../utils/clearEmulators.js";

if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.GCLOUD_PROJECT?.startsWith("demo-")) throw new Error("Emulator required");

const now = Timestamp.now();
const crew: Crew = {
  crewId: "iron-crew", name: "The Iron Crew", description: null, ownerUid: "norman",
  memberUids: ["norman", "dante"], memberCount: 2,
  members: { norman: { role: "owner", joinedAt: now }, dante: { role: "member", joinedAt: now } },
  createdAt: now, updatedAt: now,
};
const crewRef = db.doc(`crews/${crew.crewId}`);
const post = getCrewMilestonePost(crew, { type: "full_weeks", threshold: 10, weekId: "2026-12-07", earnedAtMs: now.toMillis() });
const postRef = db.doc(`feedItems/${post.feedItemId}`);
const isInFeed = async (uid: string) => (await db.doc(`userFeeds/${uid}/items/${post.feedItemId}`).get()).exists;

beforeEach(async () => {
  await clearFirestore();
  // Stranger is Norman's friend, but isn't in the crew.
  for (const uid of ["norman", "dante", "stranger"]) await db.doc(`users/${uid}`).set({ uid });
  await db.doc("users/norman/friends/stranger").set({ uid: "stranger" });
  await crewRef.set(crew);
  await postRef.set(post);
});
afterAll(async () => {
  await clearFirestore();
  await db.terminate();
});

test("goes to crew members only, not their friends", async () => {
  await deliverToCrewMembers(post.feedItemId);
  expect(await isInFeed("norman")).toBe(true);
  expect(await isInFeed("dante")).toBe(true);
  expect(await isInFeed("stranger")).toBe(false);
});

test("skips members whose accounts are being deleted, and other kinds of posts", async () => {
  await db.doc("accountDeletions/dante").set({ uid: "dante" });
  await deliverToCrewMembers(post.feedItemId);
  expect(await isInFeed("dante")).toBe(false);

  await db.doc("feedItems/workout").set({ ...post, feedItemId: "workout", type: "workout_completed" });
  await deliverToCrewMembers("workout");
  expect((await db.doc("userFeeds/norman/items/workout").get()).exists).toBe(false);
});

test("only current members can give or remove respect", async () => {
  await handleRespectFeedPost("dante", post.feedItemId);
  expect((await postRef.get()).get("respectCount")).toBe(1);
  await handleRespectFeedPost("dante", post.feedItemId);
  expect((await postRef.get()).get("respectCount")).toBe(0);
  await expect(handleRespectFeedPost("stranger", post.feedItemId)).rejects.toMatchObject({ code: "permission-denied" });
});

test("leaving removes the crew's posts from that person's feed only", async () => {
  await deliverToCrewMembers(post.feedItemId);
  await db.doc("userFeeds/dante/items/workout").set({ actorUid: "norman" });
  await removePostsAfterCrewChange(crew.crewId, crew, { ...crew, memberUids: ["norman"] });
  expect(await isInFeed("dante")).toBe(false);
  expect(await isInFeed("norman")).toBe(true);
  expect((await db.doc("userFeeds/dante/items/workout").get()).exists).toBe(true);
  expect((await postRef.get()).exists).toBe(true);
});

test("deleting the crew removes its posts and their respects everywhere", async () => {
  await deliverToCrewMembers(post.feedItemId);
  await handleRespectFeedPost("dante", post.feedItemId);
  await removePostsAfterCrewChange(crew.crewId, crew, undefined);
  expect(await isInFeed("norman")).toBe(false);
  expect(await isInFeed("dante")).toBe(false);
  expect((await postRef.get()).exists).toBe(false);
  expect((await postRef.collection("respects").get()).size).toBe(0);
});
