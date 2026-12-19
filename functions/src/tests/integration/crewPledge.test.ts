/// <reference types="jest" />
import type { Crew, CrewPledgeDoc } from "@builtmode/shared/types/crew";
import { Timestamp } from "firebase-admin/firestore";
import { handleEndPledge, handleGetCrewDetails, handleGetWorkoutPledges, handleMakePledge } from "../../functions/crew.js";
import { handleRespectFeedPost } from "../../functions/social.js";
import { db } from "../../lib/firebaseAdmin.js";
import { closePledgeWeeks, recordPledgeDays } from "../../services/crewPledges.js";
import { sendInboxNotification, sendPushNotificationToUser } from "../../services/notificationService.js";
import { deliverToCrewMembers } from "../../triggers/deliverCrewMilestonePost.js";
import { removePostsAfterCrewChange } from "../../triggers/removeCrewPosts.js";
import type { Workout } from "../../types/workout.js";
import { addWeeks } from "../../utils/time.js";
import { handleGetWeekId } from "../../utils/weekId.js";
import { clearFirestore } from "../utils/clearEmulators.js";

jest.mock("../../services/notificationService.js", () => ({
  sendPushNotificationToUser: jest.fn(),
  sendInboxNotification: jest.fn(),
}));
if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.GCLOUD_PROJECT?.startsWith("demo-")) throw new Error("Emulator required");

const CREW = "iron-crew";
const TIMEZONE = "America/New_York";
const thisWeek = handleGetWeekId(new Date(), TIMEZONE);
const now = Timestamp.now();
const crewRef = db.doc(`crews/${CREW}`);
const terms = {
  crewId: CREW, exercises: [{ exerciseId: "back-squat", name: "Back Squat", metricType: "weight_reps" as const }],
  minimum: null, timesPerWeek: 2, weeks: 2,
};

const getPledges = async () => (await db.collection("crewPledges").get()).docs.map((doc) => doc.data() as CrewPledgeDoc);
/** Saves a workout `dayNumber` days into the given week. */
const squat = (weekId: string, dayNumber: number, exerciseId = "back-squat") => recordPledgeDays({
  uid: "norman", weekId, localDateKey: `${weekId}+${dayNumber}`,
  exercises: [{ id: "1", exerciseId, name: "Exercise", metricType: "weight_reps", units: "lbs", sets: [{ id: "1", reps: 5 }] }],
} as unknown as Workout);
const close = (weekId: string, isDeload = false) => closePledgeWeeks("norman", weekId, isDeload, now);

async function keepWholePledge() {
  await handleMakePledge("norman", terms);
  const [{ pledgeId }] = await getPledges();
  for (const week of [addWeeks(thisWeek, 1), addWeeks(thisWeek, 2)]) {
    await squat(week, 1);
    await squat(week, 3);
    await close(week);
  }
  return `crew_pledge_${pledgeId}`;
}

beforeEach(async () => {
  await clearFirestore();
  jest.clearAllMocks();
  for (const uid of ["norman", "dante", "stranger"]) {
    await db.doc(`users/${uid}`).set({ uid, homeTimezone: TIMEZONE, weeklyTargetDays: 4 });
    await db.doc(`publicProfiles/${uid}`).set({ uid, displayName: uid === "norman" ? "Norman" : uid });
  }
  await crewRef.set({
    crewId: CREW, name: "The Iron Crew", description: null, ownerUid: "norman", memberUids: ["norman", "dante"], memberCount: 2,
    members: { norman: { role: "owner", joinedAt: now }, dante: { role: "member", joinedAt: now } },
  });
});
afterAll(async () => {
  await clearFirestore();
  await db.terminate();
});

test("a pledge starts next Monday and tells the crew quietly", async () => {
  await handleMakePledge("norman", terms);
  expect((await handleGetCrewDetails("dante", { crewId: CREW })).pledges).toEqual([expect.objectContaining({
    uid: "norman", startWeekId: addWeeks(thisWeek, 1), weekNumber: 0, weeksCounted: 0, isFinished: false,
  })]);
  expect(sendInboxNotification).toHaveBeenCalledTimes(1);
  expect(sendInboxNotification).toHaveBeenCalledWith(expect.objectContaining({
    recipientUid: "dante", type: "crew_pledge", body: "Norman made a pledge: Back Squat, 2 times a week, for 2 weeks.",
  }));
  expect(sendPushNotificationToUser).not.toHaveBeenCalled();
});

test("only members can pledge, one at a time", async () => {
  await expect(handleMakePledge("stranger", terms)).rejects.toMatchObject({ code: "not-found" });
  await handleMakePledge("norman", terms);
  await expect(handleMakePledge("norman", terms)).rejects.toMatchObject({ code: "already-exists" });
  await handleMakePledge("dante", terms);
  expect(await getPledges()).toHaveLength(2);
});

test("days a week can't pass the weekly target, including one that's about to change", async () => {
  await expect(handleMakePledge("norman", { ...terms, timesPerWeek: 5 })).rejects.toMatchObject({ code: "failed-precondition" });
  await db.doc("users/norman").update({ pendingWeeklyTargetDays: 3 });
  await expect(handleMakePledge("norman", { ...terms, timesPerWeek: 4 })).rejects.toMatchObject({ code: "failed-precondition" });
  await handleMakePledge("norman", { ...terms, timesPerWeek: 3 });
});

test("counts each day once, only for its exercises and only during its weeks", async () => {
  await handleMakePledge("norman", terms);
  const first = addWeeks(thisWeek, 1);
  await squat(thisWeek, 1);
  await squat(first, 1);
  await squat(first, 1);
  await squat(first, 2, "bench-press");
  await squat(addWeeks(thisWeek, 3), 1);
  expect((await getPledges())[0].days).toEqual({ [first]: [`${first}+1`] });
});

test("shows a finished workout the pledges it counted toward, including today once", async () => {
  const week = addWeeks(thisWeek, 1);
  const save = (sessionId: string, dayNumber: number, exerciseId = "back-squat") => db.doc(`workouts/${sessionId}`).set({
    uid: "norman", sessionId, weekId: week, localDateKey: `${week}+${dayNumber}`, exercises: [{ id: "1", exerciseId, sets: [] }],
  });
  const getShown = async (sessionId: string) => (await handleGetWorkoutPledges("norman", { sessionId }))
    .map(({ crewName, pledge }) => `${crewName}: ${pledge.daysThisWeek} of ${pledge.timesPerWeek}, week ${pledge.weekNumber}`);
  await db.doc("crews/night-crew").set({ ...(await crewRef.get()).data(), crewId: "night-crew", name: "Night Crew" });
  await handleMakePledge("norman", terms);
  await squat(week, 1);
  await save("second-day", 2);
  expect(await getShown("second-day")).toEqual(["The Iron Crew: 2 of 2, week 1"]);

  // The same answer once the day has been recorded, and for every crew it counts for.
  await squat(week, 2);
  await handleMakePledge("norman", { ...terms, crewId: "night-crew", timesPerWeek: 3 });
  expect((await getShown("second-day")).sort()).toEqual(["Night Crew: 1 of 3, week 1", "The Iron Crew: 2 of 2, week 1"]);

  await save("bench-day", 3, "bench-press");
  expect(await getShown("bench-day")).toEqual([]);
  await expect(handleGetWorkoutPledges("dante", { sessionId: "second-day" })).rejects.toMatchObject({ code: "not-found" });
  await expect(handleGetWorkoutPledges("norman", { sessionId: "missing" })).rejects.toMatchObject({ code: "not-found" });
});

test("a pledge kept every week finishes and posts to the crew only", async () => {
  const postId = await keepWholePledge();
  await close(addWeeks(thisWeek, 2));
  const [pledge] = (await handleGetCrewDetails("dante", { crewId: CREW })).pledges;
  expect(pledge).toMatchObject({ isFinished: true, weeksKept: 2, weeksCounted: 2 });

  expect((await db.doc(`feedItems/${postId}`).get()).data()).toMatchObject({
    type: "crew_pledge", actorUid: CREW,
    pledge: { uid: "norman", displayName: "Norman", sentence: "Back Squat, 2 times a week, for 2 weeks", weeksKept: 2 },
  });
  await db.doc("users/norman/friends/stranger").set({ uid: "stranger" });
  await deliverToCrewMembers(postId);
  expect((await db.doc(`userFeeds/dante/items/${postId}`).get()).exists).toBe(true);
  expect((await db.doc(`userFeeds/stranger/items/${postId}`).get()).exists).toBe(false);
  await handleRespectFeedPost("dante", postId);
  await expect(handleRespectFeedPost("stranger", postId)).rejects.toMatchObject({ code: "permission-denied" });
  // A new one can start once the last is finished.
  await handleMakePledge("norman", terms);
});

test("a missed week finishes without a post, and a deload week isn't a miss", async () => {
  await handleMakePledge("norman", terms);
  await squat(addWeeks(thisWeek, 1), 1);
  await close(thisWeek);
  await close(addWeeks(thisWeek, 1));
  await close(addWeeks(thisWeek, 2), true);
  const [pledge] = (await handleGetCrewDetails("dante", { crewId: CREW })).pledges;
  expect(pledge).toMatchObject({ isFinished: true, weeksKept: 0, weeksCounted: 1 });
  expect((await db.collection("feedItems").get()).empty).toBe(true);
});

test("a finished pledge is shown for 30 days", async () => {
  await handleMakePledge("norman", terms);
  const [{ pledgeId }] = await getPledges();
  const daysAgo = (days: number) => Timestamp.fromMillis(Date.now() - days * 24 * 60 * 60 * 1000);
  const getShown = async () => (await handleGetCrewDetails("dante", { crewId: CREW })).pledges;
  await db.doc(`crewPledges/${pledgeId}`).update({ finishedAt: daysAgo(29) });
  expect(await getShown()).toHaveLength(1);
  await db.doc(`crewPledges/${pledgeId}`).update({ finishedAt: daysAgo(31) });
  expect(await getShown()).toEqual([]);
});

test("ending a pledge removes only the caller's active one", async () => {
  await keepWholePledge();
  await handleMakePledge("norman", terms);
  await handleMakePledge("dante", terms);
  await handleEndPledge("norman", { crewId: CREW });
  expect((await getPledges()).map(({ uid, finishedAt }) => [uid, !!finishedAt]).sort()).toEqual([["dante", false], ["norman", true]]);
});

test("leaving the crew removes the member's pledges and their posts from everyone's feed", async () => {
  const postId = await keepWholePledge();
  await deliverToCrewMembers(postId);
  await handleMakePledge("dante", terms);
  const crew = (await crewRef.get()).data() as Crew;
  await removePostsAfterCrewChange(CREW, crew, { ...crew, memberUids: ["dante"] });
  expect((await getPledges()).map(({ uid }) => uid)).toEqual(["dante"]);
  expect((await db.doc(`feedItems/${postId}`).get()).exists).toBe(false);
  expect((await db.doc(`userFeeds/dante/items/${postId}`).get()).exists).toBe(false);

  await removePostsAfterCrewChange(CREW, { ...crew, memberUids: ["dante"] }, undefined);
  expect(await getPledges()).toEqual([]);
});
