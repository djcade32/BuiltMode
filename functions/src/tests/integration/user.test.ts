/// <reference types="jest" />
import type { CreateUserProfileRequest } from "@builtmode/shared/types/user";
import { handleCreateUserProfile, handleUpdateMetrics } from "../../functions/user.js";
import { db } from "../../lib/firebaseAdmin.js";
import { createUserProfileRequestSchema } from "@builtmode/shared/schemas/user";
import { clearAuth, clearFirestore } from "../utils/clearEmulators.js";

if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.GCLOUD_PROJECT?.startsWith("demo-")) {
  throw new Error("User tests require a demo project and Firestore emulator.");
}

describe("handleCreateUserProfile", () => {
  let uid: string;
  let uid2: string;
  let username: string;
  let usernameLower: string;
  let input: CreateUserProfileRequest;

  beforeEach(async () => {
    const unique = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    uid = `test-user-${unique}`;
    uid2 = `other-user-${unique}`;
    username = `djcade32_${unique}`;
    usernameLower = username.toLowerCase();

    input = {
      username,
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
  });

  afterEach(async () => {
    for (const id of [uid, uid2]) {
      await db.recursiveDelete(db.doc(`users/${id}`));
      for (const collection of ["publicProfiles", "userStats", "leaderboardEntries"]) {
        await db.doc(`${collection}/${id}`).delete();
      }
    }
    await db.doc(`usernames/${usernameLower}`).delete();
  });
  test.each([undefined, false, true])("creates the sharing preference atomically for opt-in %s", async (choice) => {
    const before = Date.now();
    await handleCreateUserProfile(uid, { ...input, automaticallyShareMilestones: choice });
    const preference = (await db.doc(`users/${uid}/milestoneSettings/sharing`).get()).data()!;
    expect(preference.enabled).toBe(choice === true);
    if (choice === true) {
      expect(preference.enabledAt).toBeGreaterThanOrEqual(before);
      expect(preference.enabledAt).toBeLessThanOrEqual(Date.now());
    } else expect(preference.enabledAt).toBeNull();
  });

  test("profile creation validation accepts an omitted preference and rejects invalid opt-in values", () => {
    const valid = { ...input, username: "valid_user" };
    expect(createUserProfileRequestSchema.safeParse(valid).success).toBe(true);
    expect(createUserProfileRequestSchema.safeParse({ ...valid, automaticallyShareMilestones: "true" }).success).toBe(false);
  });

  test("creates user doc, username index, and leaderboard entry", async () => {
    await handleCreateUserProfile(uid, input);

    const [userSnap, leaderboardSnap, usernameSnap] = await Promise.all([
      db.doc(`users/${uid}`).get(),
      db.doc(`leaderboardEntries/${uid}`).get(),
      db.doc(`usernames/${usernameLower}`).get(),
    ]);

    expect(userSnap.exists).toBe(true);
    expect(leaderboardSnap.exists).toBe(true);
    expect(usernameSnap.exists).toBe(true);

    expect(userSnap.data()).toMatchObject({
      uid,
      username: input.username,
      usernameLower,
      goal: input.goal,
      metrics: input.metrics,
      displayName: input.displayName,
      homeTimezone: input.homeTimezone,
      weeklyTargetDays: input.weeklyTargetDays,
    });

    expect(leaderboardSnap.data()).toMatchObject({
      uid,
      usernameLower,
      displayName: input.displayName,
      isRanked: false,
      modeScore: 0,
      streakWeeks: 0,
    });

    expect(usernameSnap.data()).toMatchObject({
      uid,
    });
  });

  test("throws if user profile already exists", async () => {
    await handleCreateUserProfile(uid, input);

    await expect(handleCreateUserProfile(uid, { ...input, automaticallyShareMilestones: true })).rejects.toMatchObject({
      code: "already-exists",
      message: "Profile already exists.",
    });
    expect((await db.doc(`users/${uid}/milestoneSettings/sharing`).get()).get("enabled")).toBe(false);

    const [userSnap, leaderboardSnap, usernameSnap] = await Promise.all([
      db.doc(`users/${uid}`).get(),
      db.doc(`leaderboardEntries/${uid}`).get(),
      db.doc(`usernames/${usernameLower}`).get(),
    ]);

    expect(userSnap.exists).toBe(true);
    expect(leaderboardSnap.exists).toBe(true);
    expect(usernameSnap.exists).toBe(true);
  });

  test("throws if username is already taken by another user", async () => {
    await handleCreateUserProfile(uid2, input);

    await expect(handleCreateUserProfile(uid, input)).rejects.toThrow();

    const originalUserSnap = await db.doc(`users/${uid2}`).get();
    const duplicateUserSnap = await db.doc(`users/${uid}`).get();

    expect(originalUserSnap.exists).toBe(true);
    expect(duplicateUserSnap.exists).toBe(false);
    expect((await db.doc(`users/${uid}/milestoneSettings/sharing`).get()).exists).toBe(false);
  });

  test("saves invitedByUid when the inviter has a profile", async () => {
    await db.doc(`users/${uid2}`).set({ uid: uid2 });

    await handleCreateUserProfile(uid, { ...input, invitedByUid: uid2 });

    expect((await db.doc(`users/${uid}`).get()).get("invitedByUid")).toBe(uid2);
  });

  test.each([
    ["an unknown user", "missing-inviter"],
    ["the new user themselves", "self"],
  ])("ignores an invite from %s and still creates the profile", async (_label, inviter) => {
    const invitedByUid = inviter === "self" ? uid : inviter;

    await handleCreateUserProfile(uid, { ...input, invitedByUid });

    const userSnap = await db.doc(`users/${uid}`).get();
    expect(userSnap.exists).toBe(true);
    expect(userSnap.get("invitedByUid")).toBeUndefined();
  });
});

describe("handleUpdateMetrics", () => {
  let uid: string;
  let input: CreateUserProfileRequest;

  beforeEach(async () => {
    await clearFirestore();
    await clearAuth();
    const unique = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    uid = `test-user-${unique}`;
    input = {
      username: `metrics_${unique}`.slice(0, 20),
      displayName: "Norman",
      goal: "BUILD MUSCLE",
      homeTimezone: "America/New_York",
      weeklyTargetDays: 4,
    };
  });

  test("saves gender and metrics to the user doc", async () => {
    await handleCreateUserProfile(uid, input);
    const metrics = {
      gender: "FEMALE" as const,
      height: 65,
      weight: 140,
      bodyFatPercentage: 22,
      system: "IMPERIAL" as const,
    };

    await expect(handleUpdateMetrics(uid, metrics)).resolves.toEqual(metrics);

    const userSnap = await db.doc(`users/${uid}`).get();
    expect(userSnap.data()?.metrics).toEqual(metrics);
  });

  test("throws if the user profile does not exist", async () => {
    await expect(
      handleUpdateMetrics(uid, { gender: "MALE", height: 70, weight: 180, bodyFatPercentage: 15, system: "IMPERIAL" }),
    ).rejects.toMatchObject({ code: "not-found" });
  });
});

afterAll(async () => { await db.terminate(); });
