/// <reference types="jest" />
import { getSharedWorkoutRequestSchema } from "@builtmode/shared/schemas/workout";
import { handleGetSharedWorkout } from "../../functions/workout.js";
import { db } from "../../lib/firebaseAdmin.js";

jest.mock("../../lib/firebaseAdmin.js", () => ({
  db: { doc: jest.fn(), collection: jest.fn(), runTransaction: jest.fn() },
}));
jest.mock("../../services/notificationService.js", () => ({ sendPushNotificationToUser: jest.fn() }));

let records: Map<string, unknown>;
const ref = (path: string) => ({ path });

beforeEach(() => {
  const exercise = { id: "e1", name: "Bench Press", metricType: "weight_reps", units: "lbs", sets: [], notes: "Sore shoulder" };
  records = new Map<string, unknown>([["workouts/session-1", {
    uid: "owner", sessionId: "session-1", status: "completed", name: "Push Day",
    workoutType: "strength", notes: "Private", photoUrl: "https://example.com/me.jpg", exercises: [exercise],
  }]]);
  (db.doc as jest.Mock).mockImplementation(ref);
  (db.collection as jest.Mock).mockImplementation((name: string) => ({ doc: (id: string) => ref(`${name}/${id}`) }));
  (db.runTransaction as jest.Mock).mockImplementation((callback) => callback({
    get: async ({ path }: { path: string }) => ({ exists: records.has(path), data: () => records.get(path) }),
  }));
});

test("returns only what a non-friend needs to repeat the workout", async () => {
  expect(await handleGetSharedWorkout("stranger", "session-1")).toEqual({
    name: "Push Day",
    workoutType: "strength",
    exercises: [{ id: "e1", name: "Bench Press", metricType: "weight_reps", units: "lbs", sets: [] }],
  });
});

test("leaves out how a run's pace changed", async () => {
  const workout = records.get("workouts/session-1") as object;
  const run = { id: "e1", name: "Outdoor Running", metricType: "distance", units: "mi",
    sets: [{ id: "s1", distanceMiles: 3, durationSec: 1500, paceSignature: [1, 1.1] }] };
  records.set("workouts/session-1", { ...workout, exercises: [run] });
  const { exercises } = await handleGetSharedWorkout("stranger", "session-1");
  expect(exercises[0].sets).toEqual([{ id: "s1", distanceMiles: 3, durationSec: 1500 }]);
});

test.each([
  ["the recipient blocked the owner", "users/stranger/blockedUsers/owner"],
  ["the owner blocked the recipient", "users/owner/blockedUsers/stranger"],
  ["the owner is deleting their account", "accountDeletions/owner"],
])("hides the workout when %s", async (_reason, path) => {
  records.set(path, {});
  await expect(handleGetSharedWorkout("stranger", "session-1")).rejects.toMatchObject({ code: "not-found" });
});

test("reports a missing workout as unavailable", async () => {
  await expect(handleGetSharedWorkout("stranger", "missing")).rejects.toMatchObject({ code: "not-found" });
});

test.each(["", "a/b", "a".repeat(129), undefined])("rejects the session ID %p", (sessionId) => {
  expect(getSharedWorkoutRequestSchema.safeParse({ sessionId }).success).toBe(false);
});
