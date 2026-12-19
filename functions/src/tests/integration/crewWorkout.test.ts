/// <reference types="jest" />
import type { CrewWorkoutDoc } from "@builtmode/shared/types/crew";
import type { CompleteWorkoutRequest } from "@builtmode/shared/types/workout";
import { Timestamp } from "firebase-admin/firestore";
import { handleGetCrewDetails, handleSetCrewWorkout } from "../../functions/crew.js";
import { handleCompleteWorkout } from "../../functions/workout.js";
import { db } from "../../lib/firebaseAdmin.js";
import { crewWorkoutRef, recordCrewWorkoutCompletion } from "../../services/crewWorkout.js";
import { sendPushNotificationToUser } from "../../services/notificationService.js";
import type { Workout } from "../../types/workout.js";
import { handleGetWeekId } from "../../utils/weekId.js";
import { clearFirestore } from "../utils/clearEmulators.js";

jest.mock("../../services/notificationService.js", () => ({
  sendPushNotificationToUser: jest.fn(),
  sendInboxNotification: jest.fn(),
}));
if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.GCLOUD_PROJECT?.startsWith("demo-")) throw new Error("Emulator required");

const send = jest.mocked(sendPushNotificationToUser);
const CREW = "iron-crew";
const TIMEZONE = "America/New_York";
const weekId = handleGetWeekId(new Date(), TIMEZONE);
const now = Timestamp.now();

const exercises = [{
  id: "squat", name: "Back Squat", metricType: "weight_reps" as const, units: "lbs" as const, notes: "Belt on",
  sets: [{ id: "s1", reps: 5, weight: 315 }, { id: "s2", reps: 5, weight: 315 }],
}];
const addTemplate = (id: string, uid: string, name: string) =>
  db.doc(`templates/${id}`).set({ id, uid, name, workoutType: "strength", notes: "Private", exercises });

const pick = (uid: string, templateId = "leg-day") => handleSetCrewWorkout(uid, { crewId: CREW, templateId });
const getSaved = async () => (await crewWorkoutRef(CREW, weekId).get()).data() as CrewWorkoutDoc;
const getShown = async (uid: string) => (await handleGetCrewDetails(uid, { crewId: CREW })).crewWorkout;

async function finish(uid: string, sessionId: string, change: Partial<Workout> = {}) {
  const link = { crewId: CREW, weekId, pickId: (await getSaved()).pickId };
  await recordCrewWorkoutCompletion({ uid, sessionId, weekId, completedAt: now, crewWorkout: link, ...change } as Workout);
}

beforeEach(async () => {
  await clearFirestore();
  send.mockReset();
  for (const uid of ["norman", "dante", "stranger"]) {
    await db.doc(`users/${uid}`).set({ uid, homeTimezone: TIMEZONE, weeklyTargetDays: 4, officialStartWeekId: weekId });
    await db.doc(`userStats/${uid}`).set({ currentWeekStreak: 0, totalWorkoutsLogged: 0 });
  }
  await db.doc(`crews/${CREW}`).set({
    crewId: CREW, name: "The Iron Crew", description: null, ownerUid: "norman", memberUids: ["norman", "dante"], memberCount: 2,
    members: { norman: { role: "owner", joinedAt: now }, dante: { role: "member", joinedAt: now } },
  });
  await addTemplate("leg-day", "norman", "Leg Day");
  await addTemplate("push-day", "norman", "Push Day");
  await addTemplate("not-mine", "dante", "Dante's Day");
});
afterAll(async () => {
  await clearFirestore();
  await db.terminate();
});

test("the owner's pick is shared without weights or notes", async () => {
  expect(await getShown("dante")).toBeNull();
  await pick("norman");
  expect(await getShown("dante")).toMatchObject({ name: "Leg Day", pickedByUid: "norman", completions: [], isLocked: false });
  expect((await getShown("dante"))?.exercises).toEqual([{
    id: "squat", name: "Back Squat", metricType: "weight_reps", units: "lbs", sets: [{ id: "s1", reps: 5 }, { id: "s2", reps: 5 }],
  }]);
  expect((await db.doc("templates/leg-day").get()).get("exercises")).toEqual(exercises);
});

test("only the first pick of the week notifies the other members", async () => {
  await pick("norman");
  await pick("norman", "push-day");
  expect(send).toHaveBeenCalledTimes(1);
  expect(send).toHaveBeenCalledWith(expect.objectContaining({
    recipientUid: "dante", type: "crew_workout", body: "This week's crew workout: Leg Day.",
  }));
});

test("only the owner can pick, and only from their own templates", async () => {
  await expect(pick("dante", "not-mine")).rejects.toMatchObject({ code: "permission-denied" });
  await expect(pick("stranger")).rejects.toMatchObject({ code: "not-found" });
  await expect(pick("norman", "not-mine")).rejects.toMatchObject({ code: "not-found" });
});

test("finishing it marks the member done once and locks the pick", async () => {
  await pick("norman");
  await finish("dante", "first");
  await finish("dante", "second");
  expect(await getShown("norman")).toMatchObject({
    completions: [{ uid: "dante", sessionId: "first", completedAtMs: now.toMillis() }], isLocked: true,
  });
  await expect(pick("norman", "push-day")).rejects.toMatchObject({ code: "failed-precondition" });
});

test("ignores non-members, another week, a workout that was swapped, and a deleted crew", async () => {
  await pick("norman");
  const oldLink = { crewId: CREW, weekId, pickId: (await getSaved()).pickId };
  await finish("stranger", "a");
  await finish("dante", "b", { weekId: "2020-01-06" });
  await pick("norman", "push-day");
  await finish("dante", "c", { crewWorkout: oldLink });
  expect((await getSaved()).completions).toEqual({});

  await finish("dante", "d", { crewWorkout: { ...oldLink, crewId: "gone" } });
});

test("someone who leaves is no longer shown, but the pick stays locked", async () => {
  await pick("norman");
  await finish("dante", "first");
  await db.doc(`crews/${CREW}`).update({ memberUids: ["norman"], memberCount: 1 });
  expect(await getShown("norman")).toMatchObject({ completions: [], isLocked: true });
});

test("a completed workout keeps its crew tag, and other workouts don't get one", async () => {
  const crewWorkout = { crewId: CREW, weekId, pickId: "pick" };
  const request: CompleteWorkoutRequest = { sessionId: "crew", exercises, duration: 60 };
  await handleCompleteWorkout("dante", { ...request, crewWorkout });
  await handleCompleteWorkout("dante", { ...request, sessionId: "solo" });
  expect((await db.doc("workouts/crew").get()).get("crewWorkout")).toEqual(crewWorkout);
  expect((await db.doc("workouts/solo").get()).data()).not.toHaveProperty("crewWorkout");
});
