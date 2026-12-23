/// <reference types="jest" />
import type { CreateUserProfileRequest } from "@builtmode/shared/types/user";
import { CompleteWorkoutRequest } from "@builtmode/shared/types/workout";
import { Timestamp } from "firebase-admin/firestore";
import { finalizeWeekAggregate } from "../../scheduled/finalizeExpiredWeeks.js";
import { handleCreateUserProfile } from "../../functions/user.js";
import { handleCompleteWorkout } from "../../functions/workout.js";
import { db } from "../../lib/firebaseAdmin.js";
import { Workout } from "../../types/workout.js";
import { clearAuth, clearFirestore } from "../utils/clearEmulators.js";

describe("handleCompleteWorkout", () => {
  const uid = "test-user-123";

  const user: CreateUserProfileRequest = {
    username: "djcade",
    displayName: "Norman",
    goal: "BUILD MUSCLE",
    metrics: {
      height: 70,
      weight: 204,
      bodyFatPercentage: 16,
      system: "IMPERIAL",
    },
    homeTimezone: "America/New_York",
    weeklyTargetDays: 4,
  };

  const workout: CompleteWorkoutRequest = {
    sessionId: "session_9f82ab45",
    name: "Thursday Grinder",
    workoutType: "conditioning",
    exercises: [
      {
        id: "ex_1",
        name: "Back Squat",
        metricType: "weight_reps",
        units: "lbs",
        notes: "Focus on depth",

        sets: [
          {
            id: "set_1",
            reps: 5,
            weight: 225,
            rpe: 7,
            completed: true,
          },
          {
            id: "set_2",
            reps: 5,
            weight: 245,
            rpe: 8,
            completed: true,
          },
          {
            id: "set_3",
            reps: 3,
            weight: 275,
            rpe: 9,
            completed: true,
          },
        ],
      },

      {
        id: "ex_2",
        name: "Pull Ups",
        metricType: "reps_only",
        units: null,

        sets: [
          {
            id: "set_4",
            reps: 12,
            completed: true,
          },
          {
            id: "set_5",
            reps: 10,
            completed: true,
          },
          {
            id: "set_6",
            reps: 8,
            completed: true,
          },
        ],
      },

      {
        id: "ex_3",
        name: "Assault Bike",
        metricType: "calories",
        units: null,

        sets: [
          {
            id: "set_7",
            calories: 20,
            durationSec: 60,
            completed: true,
          },
          {
            id: "set_8",
            calories: 18,
            durationSec: 60,
            completed: true,
          },
        ],
      },

      {
        id: "ex_4",
        name: "1 Mile Run",
        metricType: "distance",
        units: "mi",

        sets: [
          {
            id: "set_9",
            distanceMiles: 1609,
            durationSec: 480,
            completed: true,
          },
        ],
      },
    ],
    duration: 700,
  };

  const workout2: CompleteWorkoutRequest = {
    sessionId: "session_9f82ab32",
    name: "Saturday Grinder",
    workoutType: "conditioning",
    exercises: [
      {
        id: "ex_1",
        name: "Back Squat",
        metricType: "weight_reps",
        units: "lbs",
        notes: "Focus on depth",

        sets: [
          {
            id: "set_1",
            reps: 5,
            weight: 225,
            rpe: 7,
            completed: true,
          },
          {
            id: "set_2",
            reps: 5,
            weight: 245,
            rpe: 8,
            completed: true,
          },
          {
            id: "set_3",
            reps: 3,
            weight: 275,
            rpe: 9,
            completed: true,
          },
        ],
      },

      {
        id: "ex_2",
        name: "Pull Ups",
        metricType: "reps_only",
        units: null,

        sets: [
          {
            id: "set_4",
            reps: 12,
            completed: true,
          },
          {
            id: "set_5",
            reps: 10,
            completed: true,
          },
          {
            id: "set_6",
            reps: 8,
            completed: true,
          },
        ],
      },

      {
        id: "ex_3",
        name: "Assault Bike",
        metricType: "calories",
        units: null,

        sets: [
          {
            id: "set_7",
            calories: 20,
            durationSec: 60,
            completed: true,
          },
          {
            id: "set_8",
            calories: 18,
            durationSec: 60,
            completed: true,
          },
        ],
      },

      {
        id: "ex_4",
        name: "1 Mile Run",
        metricType: "distance",
        units: "mi",

        sets: [
          {
            id: "set_9",
            distanceMiles: 1609,
            durationSec: 480,
            completed: true,
          },
        ],
      },
    ],
    duration: 700,
  };

  beforeEach(async () => {
    jest.spyOn(Timestamp, "now").mockReturnValue(Timestamp.fromDate(new Date("2026-11-24T18:00:00Z")));
    await clearFirestore();
    await clearAuth();
    await handleCreateUserProfile(uid, user);
  });

  afterEach(() => jest.restoreAllMocks());

  const startOfficialWeek = () => db.doc(`users/${uid}`).update({
    officialStartWeekId: "2026-11-23", officialWeekStatus: "official",
    currentWeekId: "2026-11-23", weeklyTargetDays: 3,
  });

  const completeOn = async (date: string) => {
    jest.mocked(Timestamp.now).mockReturnValue(Timestamp.fromDate(new Date(`${date}T18:00:00Z`)));
    return handleCompleteWorkout(uid, { ...workout, sessionId: `session-${date}` });
  };

  const completeThreeDayTarget = async () => {
    await completeOn("2026-11-23");
    await completeOn("2026-11-24");
    return completeOn("2026-11-25");
  };

  test("extra workouts preserve the score and credit timestamps, then finalize without a second credit", async () => {
    await startOfficialWeek();
    const completed = await completeThreeDayTarget();
    expect(completed).toMatchObject({ modeScore: 59, streakWeeks: 1, weeklyTargetDays: 3 });
    const ref = db.doc(`userWeekAggregates/${uid}_2026-11-23`);
    const creditedWeek = (await ref.get()).data()!;

    const extra = await completeOn("2026-11-26");
    const afterExtra = (await ref.get()).data()!;
    expect(extra).toMatchObject({ modeScore: 59, streakWeeks: 1, modeScoreDifference: 0 });
    expect(afterExtra.streakCreditedAt).toEqual(creditedWeek.streakCreditedAt);
    expect(afterExtra.targetMetAt).toEqual(creditedWeek.targetMetAt);
    expect(afterExtra.scoreVersion).toBe(2);

    await finalizeWeekAggregate(ref.path, Timestamp.fromDate(new Date("2026-11-30T10:00:00Z")));
    expect((await db.doc(`userStats/${uid}`).get()).data()).toMatchObject({
      modeScore: 59, currentWeekStreak: 1, totalTargetsMet: 1,
    });
  });

  test("the first workout next week does not lower the score while finalization is pending", async () => {
    await startOfficialWeek();
    await completeThreeDayTarget();
    const nextWeek = await completeOn("2026-11-30");
    expect(nextWeek).toMatchObject({ modeScore: 59, streakWeeks: 1, activeDaysThisWeek: 1 });
  });

  test("the current week's saved target wins over a changed user target", async () => {
    await startOfficialWeek();
    await completeOn("2026-11-23");
    await completeOn("2026-11-24");
    await db.doc(`users/${uid}`).update({ weeklyTargetDays: 5 });
    expect(await completeOn("2026-11-25")).toMatchObject({
      modeScore: 59, streakWeeks: 1, weeklyTargetDays: 3,
    });
  });

  test("meeting a practice-week target does not build the official streak", async () => {
    await db.doc(`users/${uid}`).update({ weeklyTargetDays: 3 });
    expect(await completeThreeDayTarget()).toMatchObject({ modeScore: null, streakWeeks: 0 });
    const week = (await db.doc(`userWeekAggregates/${uid}_2026-11-23`).get()).data()!;
    expect(week.streakCreditedAt).toBeNull();
    expect((await db.doc(`userStats/${uid}`).get()).get("totalTargetsMet")).toBe(0);
  });

  test("deload workouts preserve the score and streak, and the next week skips the deload baseline", async () => {
    await startOfficialWeek();
    await completeThreeDayTarget();
    await db.doc(`userWeekAggregates/${uid}_2026-11-30`).set({
      isOfficialWeek: true, weeklyTargetDays: 3, activeDaysThisWeek: 0,
      isDeloadWeek: true, modeScore: 59, scoreVersion: 2,
      streakStatus: "inactive", streakCreditedAt: null, targetMetAt: null,
      finalizedAt: null,
    });
    expect(await completeOn("2026-11-30")).toMatchObject({ modeScore: 59, streakWeeks: 1 });
    await completeOn("2026-12-01");
    expect(await completeOn("2026-12-02")).toMatchObject({ modeScore: 59, streakWeeks: 1 });
    expect((await db.doc(`userStats/${uid}`).get()).get("totalTargetsMet")).toBe(1);
    expect((await db.doc(`userWeekAggregates/${uid}_2026-11-30`).get()).get("streakCreditedAt")).toBeNull();
    expect(await completeOn("2026-12-07")).toMatchObject({ modeScore: 59, streakWeeks: 1 });
  });

  test("creates workout doc, userWeekDays dayMarker doc, and userWeekAggregate doc", async () => {
    await handleCompleteWorkout(uid, workout);

    const workoutDoc = await db.doc(`workouts/${workout.sessionId}`).get();
    const workoutData = workoutDoc.data() as Workout;

    const localDateKey = workoutData.localDateKey;
    const weekId = workoutData.weekId;

    const [dayMarker, weekAggregate] = await Promise.all([
      db.doc(`userWeekDays/${uid}_${weekId}/days/${localDateKey}`).get(),
      db.doc(`userWeekAggregates/${uid}_${weekId}`).get(),
    ]);

    expect(workoutDoc.exists).toBe(true);
    expect(dayMarker.exists).toBe(true);
    expect(weekAggregate.exists).toBe(true);

    expect(workoutData).toMatchObject({
      uid,
      status: "completed",
      voidedAt: null,
      ...workout,
    });

    expect(workoutData.completedAt).toBeDefined();
    expect(workoutData.createdAt).toBeDefined();
    expect(workoutData.updatedAt).toBeDefined();
    expect(workoutData.lockedAt).toBeDefined();

    expect(workoutData.lockedAt.toMillis()).toBe(
      workoutData.completedAt.toMillis() + 5 * 60 * 1000,
    );

    expect(dayMarker.data()).toMatchObject({
      uid,
      weekId,
      localDateKey,
    });

    expect(weekAggregate.data()).toMatchObject({
      uid,
      weekId,
      isOfficialWeek: false,
      weeklyTargetDays: 4,
      activeDaysThisWeek: 1,
      metTargetThisWeek: false,
      streakWeeks: 0,
      streakStatus: "inactive",
      isDeloadWeek: false,
      modeScore: null,
      scoreVersion: 2,
    });
  });

  test("completing the same session twice counts it once and returns the saved result", async () => {
    const first = await handleCompleteWorkout(uid, workout);
    const monthId = first.workoutLocalDate.slice(0, 7);
    const readCounts = async () => ({
      totalWorkoutsLogged: (await db.doc(`userStats/${uid}`).get()).get("totalWorkoutsLogged"),
      totalWorkouts: (await db.doc(`userMonthAggregates/${uid}_${monthId}`).get()).get("totalWorkouts"),
      squatSessions: (await db.doc(`users/${uid}/exerciseStats/back-squat`).get()).get("totalSessions"),
    });
    const countsAfterFirst = await readCounts();

    const retry = await handleCompleteWorkout(uid, workout);

    expect(await readCounts()).toEqual(countsAfterFirst);
    expect(countsAfterFirst.squatSessions).toBe(1);
    const history = await db.collection(`users/${uid}/exerciseStats/back-squat/recordHistory`).get();
    expect(history.size).toBe(2);
    expect(retry).toMatchObject({
      sessionId: first.sessionId,
      weekId: first.weekId,
      activeDaysThisWeek: first.activeDaysThisWeek,
      weeklyTargetDays: first.weeklyTargetDays,
      lockedAt: first.lockedAt,
      workoutLocalDateTimeISO: first.workoutLocalDateTimeISO,
      modeScoreDifference: 0,
      newRecords: [],
    });
  });

  test("a completion-only activity earns the day and sets no records", async () => {
    const response = await handleCompleteWorkout(uid, { ...workout,
      exercises: [{ id: "yoga", exerciseId: "custom:yoga", name: "Yoga", metricType: "completion", units: null, sets: [{ id: "1" }] }] });
    expect(response.newRecords ?? []).toEqual([]);
    const saved = (await db.doc(`workouts/${workout.sessionId}`).get()).data() as Workout;
    expect(saved.exercises[0]).toMatchObject({ name: "Yoga", metricType: "completion" });
    const days = await db.collection(`userWeekDays/${uid}_${response.weekId}/days`).get();
    expect(days.size).toBe(1);
  });

  describe("a save delayed after finishing", () => {
    // New York is UTC-5 here, so 04:50Z is 11:50 PM the night before.
    const saveAt = (savedAt: string, finishedAt: string) => {
      jest.mocked(Timestamp.now).mockReturnValue(Timestamp.fromDate(new Date(savedAt)));
      return handleCompleteWorkout(uid, { ...workout, finishedAtMs: Date.parse(finishedAt) });
    };

    test("counts for the day the workout ended when it saves after midnight", async () => {
      const response = await saveAt("2026-11-25T05:10:00Z", "2026-11-25T04:50:00Z");
      expect(response).toMatchObject({ workoutLocalDate: "2026-11-24", workoutLocalTime: "23:50", weekId: "2026-11-23" });

      const saved = (await db.doc(`workouts/${workout.sessionId}`).get()).data() as Workout;
      expect(saved.localDateKey).toBe("2026-11-24");
      expect(saved.completedAt.toDate().toISOString()).toBe("2026-11-25T04:50:00.000Z");
      expect(saved.createdAt.toDate().toISOString()).toBe("2026-11-25T05:10:00.000Z");
      const days = await db.collection(`userWeekDays/${uid}_2026-11-23/days`).get();
      expect(days.docs.map((day) => day.id)).toEqual(["2026-11-24"]);
    });

    test.each([
      ["exactly 12 hours late keeps the finish time", "2026-11-25T16:00:00Z", "2026-11-25T04:00:00Z", "2026-11-24"],
      ["over 12 hours late counts now", "2026-11-25T16:00:01Z", "2026-11-25T04:00:00Z", "2026-11-25"],
      ["a finish time in the future counts now", "2026-11-25T04:50:00Z", "2026-11-25T05:10:00Z", "2026-11-24"],
      ["Sunday night saved before the Monday 4 AM reset keeps Sunday", "2026-11-30T08:59:00Z", "2026-11-30T03:00:00Z", "2026-11-29"],
      ["Sunday night saved after the Monday 4 AM reset counts now", "2026-11-30T09:01:00Z", "2026-11-30T03:00:00Z", "2026-11-30"],
    ])("%s", async (_, savedAt, finishedAt, localDate) => {
      const response = await saveAt(savedAt, finishedAt);
      expect(response.workoutLocalDate).toBe(localDate);
      expect(response.weekId).toBe(savedAt === "2026-11-30T09:01:00Z" ? "2026-11-30" : "2026-11-23");
    });
  });

  test("another user cannot complete or overwrite an existing session", async () => {
    await handleCompleteWorkout(uid, workout);
    const otherUid = "other-user-456";
    await handleCreateUserProfile(otherUid, { ...user, username: "someoneelse" });

    await expect(handleCompleteWorkout(otherUid, { ...workout, name: "Overwritten" }))
      .rejects.toMatchObject({ code: "already-exists" });

    const saved = await db.doc(`workouts/${workout.sessionId}`).get();
    expect(saved.get("uid")).toBe(uid);
    expect(saved.get("name")).toBe(workout.name);
    expect((await db.doc(`userStats/${otherUid}`).get()).get("totalWorkoutsLogged")).toBe(0);
  });

  test("saves exercise IDs and PRs, and returns records the workout beat", async () => {
    const first = await handleCompleteWorkout(uid, workout);
    expect(first.newRecords).toEqual([]);

    const workoutData = (await db.doc(`workouts/${workout.sessionId}`).get()).data() as Workout;
    expect(workoutData.exerciseIds).toEqual(["back-squat", "pull-ups", "assault-bike", "1-mile-run"]);

    const squatRef = db.doc(`users/${uid}/exerciseStats/back-squat`);
    expect((await squatRef.get()).data()).toMatchObject({
      totalSessions: 1,
      records: { maxWeight: { set: { id: "set_3", weight: 275 }, sessionId: workout.sessionId } },
    });

    const heavier: CompleteWorkoutRequest = {
      ...workout,
      sessionId: "session_heavier",
      exercises: [{
        id: "ex_new", exerciseId: "back-squat", name: "Back Squat", metricType: "weight_reps", units: "lbs",
        sets: [{ id: "set_heavy", weight: 295, reps: 3 }],
      }],
    };
    const second = await handleCompleteWorkout(uid, heavier);

    expect(second.newRecords).toEqual(expect.arrayContaining([
      expect.objectContaining({
        exerciseId: "back-squat", name: "Back Squat", recordType: "maxWeight",
        record: expect.objectContaining({ set: expect.objectContaining({ id: "set_heavy" }), units: "lbs" }),
      }),
      expect.objectContaining({ exerciseId: "back-squat", name: "Back Squat", recordType: "bestSet" }),
    ]));
    expect((await squatRef.get()).data()).toMatchObject({
      totalSessions: 2,
      lastSessionId: "session_heavier",
      records: { maxWeight: { set: { id: "set_heavy" }, sessionId: "session_heavier" } },
    });

    const history = await squatRef.collection("recordHistory").orderBy("achievedAt").get();
    expect(history.docs.map((doc) => doc.id)).toEqual(expect.arrayContaining([
      `${workout.sessionId}_maxWeight`, `${workout.sessionId}_bestSet`,
      "session_heavier_maxWeight", "session_heavier_bestSet",
    ]));
    expect(history.size).toBe(4);
    expect(history.docs.at(-1)!.data()).toMatchObject({ set: { id: "set_heavy" }, sessionId: "session_heavier" });
  });

  test("should not increment activeDaysThisWeek when logging two workouts for the same day", async () => {
    await handleCompleteWorkout(uid, workout);
    await handleCompleteWorkout(uid, workout2);

    const workoutDoc = await db.doc(`workouts/${workout2.sessionId}`).get();
    const workoutData = workoutDoc.data() as Workout;

    const localDateKey = workoutData.localDateKey;
    const weekId = workoutData.weekId;

    const [dayMarker, weekAggregate] = await Promise.all([
      db.doc(`userWeekDays/${uid}_${weekId}/days/${localDateKey}`).get(),
      db.doc(`userWeekAggregates/${uid}_${weekId}`).get(),
    ]);

    expect(workoutDoc.exists).toBe(true);
    expect(dayMarker.exists).toBe(true);
    expect(weekAggregate.exists).toBe(true);

    expect(workoutData).toMatchObject({
      uid,
      status: "completed",
      voidedAt: null,
      ...workout2,
    });

    expect(workoutData.completedAt).toBeDefined();
    expect(workoutData.createdAt).toBeDefined();
    expect(workoutData.updatedAt).toBeDefined();
    expect(workoutData.lockedAt).toBeDefined();

    expect(workoutData.lockedAt.toMillis()).toBe(
      workoutData.completedAt.toMillis() + 5 * 60 * 1000,
    );

    expect(dayMarker.data()).toMatchObject({
      uid,
      weekId,
      localDateKey,
    });

    expect(weekAggregate.data()).toMatchObject({
      uid,
      weekId,
      isOfficialWeek: false,
      weeklyTargetDays: 4,
      activeDaysThisWeek: 1,
      metTargetThisWeek: false,
      streakWeeks: 0,
      streakStatus: "inactive",
      isDeloadWeek: false,
      modeScore: null,
      scoreVersion: 2,
    });
  });
});
