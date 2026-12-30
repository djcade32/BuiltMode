/// <reference types="jest" />
import { Timestamp } from "firebase-admin/firestore";
import { handleGetYearRecap } from "../../functions/yearRecap.js";
import { db } from "../../lib/firebaseAdmin.js";

// These tests must never target production.
if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.GCLOUD_PROJECT?.startsWith("demo-")) {
  throw new Error("Year recap tests require a demo project and Firestore emulator.");
}

const uid = "year-recap-owner";
const other = "year-recap-other";
const lastWeekRef = db.doc(`userWeekAggregates/${uid}_2026-12-28`);
const sessionIds = ["recap-dec", "recap-eve", "recap-2027", "recap-voided", "recap-other"];
const at = (iso: string) => Timestamp.fromDate(new Date(iso));
/** Monday at 4:30 AM in New York, half an hour after the last week closed. */
const afterClose = new Date("2027-01-04T09:30:00Z");

const saveWorkout = (sessionId: string, owner: string, completedAt: string, localDateKey: string, status = "completed") =>
  db.doc(`workouts/${sessionId}`).set({
    uid: owner, sessionId, completedAt: at(completedAt), localDateKey, status, duration: 3600,
    exercises: [{ id: "1", exerciseId: "squat", name: "Squat", metricType: "weight_reps", units: "lbs", sets: [{ id: "1", weight: 200, reps: 5 }] }],
  });

const clean = async () => {
  await Promise.all([uid, other].map((id) => db.recursiveDelete(db.doc(`users/${id}`))));
  await Promise.all([...sessionIds.map((id) => db.doc(`workouts/${id}`).delete()), lastWeekRef.delete(),
    db.doc(`accountDeletions/${uid}`).delete()]);
};

beforeEach(async () => {
  await clean();
  await db.doc(`users/${uid}`).set({ uid, homeTimezone: "America/New_York" });
  await lastWeekRef.set({
    uid, weekId: "2026-12-28", isOfficialWeek: true, isDeloadWeek: false, metTargetThisWeek: true, weeklyTargetDays: 2,
    finalizedAt: at("2027-01-04T09:00:00Z"),
  });
  await saveWorkout("recap-dec", uid, "2026-12-29T18:00:00Z", "2026-12-29");
  // Still December 31 in New York.
  await saveWorkout("recap-eve", uid, "2027-01-01T03:00:00Z", "2026-12-31");
  await saveWorkout("recap-2027", uid, "2027-01-01T18:00:00Z", "2027-01-01");
  await saveWorkout("recap-voided", uid, "2026-12-30T18:00:00Z", "2026-12-30", "voided");
  await saveWorkout("recap-other", other, "2026-12-30T18:00:00Z", "2026-12-30");
  const squat = db.doc(`users/${uid}/exerciseStats/squat`);
  await squat.set({ name: "Squat", latestRecord: { type: "maxWeight", achievedAt: at("2027-01-01T03:00:00Z") } });
  for (const [sessionId, iso, score] of [["recap-dec", "2026-12-29T18:00:00Z", 90], ["recap-eve", "2027-01-01T03:00:00Z", 95]] as const) {
    await squat.collection("recordHistory").doc(`${sessionId}_maxWeight`).set({
      recordType: "maxWeight", score, set: { id: "1" }, units: "lbs", sessionId, achievedAt: at(iso),
    });
  }
});
afterAll(async () => { await clean(); await db.terminate(); });

test("returns only the user's own workouts from that local year", async () => {
  const response = await handleGetYearRecap(uid, { year: 2026 }, afterClose);
  expect(response).toMatchObject({
    status: "ready",
    recap: {
      activeDateKeys: ["2026-12-29", "2026-12-31"], workouts: 2, recordCount: 1,
      weeks: [{ weekId: "2026-12-28", result: "met" }], biggestGain: { name: "Squat" },
    },
  });
});

test("isn't ready until the last week has closed and been finalized", async () => {
  // 3:30 AM in New York, before the 4 AM reset.
  expect(await handleGetYearRecap(uid, { year: 2026 }, new Date("2027-01-04T08:30:00Z"))).toEqual({ status: "not_ready" });
  await lastWeekRef.update({ finalizedAt: null });
  expect(await handleGetYearRecap(uid, { year: 2026 }, afterClose)).toEqual({ status: "not_ready" });
});

test("a practice week never holds the recap back", async () => {
  await lastWeekRef.update({ finalizedAt: null, isOfficialWeek: false });
  expect((await handleGetYearRecap(uid, { year: 2026 }, afterClose)).status).toBe("ready");
});

test("someone with no workouts has no recap", async () => {
  await db.doc(`users/${other}`).set({ uid: other, homeTimezone: "UTC" });
  await db.doc("workouts/recap-other").delete();
  expect(await handleGetYearRecap(other, { year: 2026 }, afterClose)).toEqual({ status: "none" });
});

test("rejects bad input and accounts being deleted", async () => {
  await expect(handleGetYearRecap(uid, { year: "2026" }, afterClose)).rejects.toMatchObject({ code: "invalid-argument" });
  await db.doc(`accountDeletions/${uid}`).set({ uid });
  await expect(handleGetYearRecap(uid, { year: 2026 }, afterClose)).rejects.toMatchObject({ code: "failed-precondition" });
});
