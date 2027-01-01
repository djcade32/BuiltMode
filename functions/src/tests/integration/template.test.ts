/// <reference types="jest" />
import { ExerciseMetricType, WorkoutType } from "@builtmode/shared/";
import { saveAsTemplateRequestSchema } from "@builtmode/shared/schemas/template";
import { Timestamp } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/https";
import { handleDeleteTemplate, handleSaveAsTemplate, handleSetTemplateDays } from "../../functions/template";
import { db } from "../../lib/firebaseAdmin.js";

const TEST_UID = "test-user-template-uid";
const TEMPLATE_ID = "test-template-id";

const buildWorkoutRequest = (overrides = {}) => ({
  id: TEMPLATE_ID,
  name: "Push Day Template",
  workoutType: "strength" as WorkoutType,
  notes: "Saved from workout history",
  exercises: [
    {
      id: "exercise-1",
      name: "Bench Press",
      sets: [
        {
          id: "set-1",
          reps: 10,
          weight: 185,
          completed: true,
        },
      ],
      metricType: "weight_reps" as ExerciseMetricType,
      units: "lbs" as const,
    },
  ],
  ...overrides,
});

const createTestUser = async (uid = TEST_UID) => {
  await db.doc(`users/${uid}`).set({
    uid,
    username: "templateuser",
    usernameLower: "templateuser",
    displayName: "Template User",
    goal: "build_muscle",
    weeklyTargetDays: 4,
    homeTimezone: "America/New_York",
    officialStartWeekId: "2026-W01",
    createdAt: Timestamp.now(),
    updatedAt: Timestamp.now(),
  });
};

const deleteDocIfExists = async (path: string) => {
  const ref = db.doc(path);
  const snap = await ref.get();

  if (snap.exists) {
    await ref.delete();
  }
};

describe("template handlers integration", () => {
  beforeEach(async () => {
    for (const id of [TEMPLATE_ID, "template-second", "template-other-owner"]) {
      await deleteDocIfExists(`templates/${id}`);
    }
    await deleteDocIfExists(`users/${TEST_UID}`);
  });

  afterAll(async () => {
    for (const id of [TEMPLATE_ID, "template-second", "template-other-owner"]) {
      await deleteDocIfExists(`templates/${id}`);
    }
    await deleteDocIfExists(`users/${TEST_UID}`);
  });

  describe("handleSaveAsTemplate", () => {
    it("saves an exercise's rep range and rejects an invalid one", async () => {
      await createTestUser();
      const [exercise] = buildWorkoutRequest().exercises;
      const withRange = (min: number, max: number) =>
        saveAsTemplateRequestSchema.safeParse(buildWorkoutRequest({ exercises: [{ ...exercise, repRange: { min, max } }] }));

      expect(withRange(12, 8).success).toBe(false);
      expect(withRange(0, 8).success).toBe(false);

      await handleSaveAsTemplate(TEST_UID, withRange(8, 12).data!);
      const saved = await db.doc(`templates/${TEMPLATE_ID}`).get();
      expect(saved.get("exercises")[0].repRange).toEqual({ min: 8, max: 12 });
    });

    it("requires confirmation for a matching name and type, then replaces the same document", async () => {
      await createTestUser();
      await handleSaveAsTemplate(TEST_UID, buildWorkoutRequest());
      const ref = db.doc(`templates/${TEMPLATE_ID}`);
      const original = (await ref.get()).data()!;
      const replacement = buildWorkoutRequest({ id: "template-second", name: "  PUSH DAY TEMPLATE  ", notes: "New notes", exercises: [] });
      await expect(handleSaveAsTemplate(TEST_UID, replacement)).rejects.toMatchObject({
        code: "already-exists", details: { templateId: TEMPLATE_ID },
      });
      expect((await ref.get()).data()).toEqual(original);
      expect(await handleSaveAsTemplate(TEST_UID, { ...replacement, overwriteTemplateId: TEMPLATE_ID })).toMatchObject({
        id: TEMPLATE_ID, name: "PUSH DAY TEMPLATE", notes: "New notes", exercises: [],
      });
      expect((await ref.get()).get("createdAt")).toEqual(original.createdAt);
      expect((await db.doc("templates/template-second").get()).exists).toBe(false);
    });

    it("allows the same name for a different workout type", async () => {
      await createTestUser();
      await handleSaveAsTemplate(TEST_UID, buildWorkoutRequest());
      await expect(handleSaveAsTemplate(TEST_UID, buildWorkoutRequest({ id: "template-second", workoutType: "cardio" })))
        .resolves.toMatchObject({ id: "template-second" });
    });

    it("does not match or overwrite another owner's template", async () => {
      await createTestUser();
      const ref = db.doc("templates/template-other-owner");
      await ref.set({ ...buildWorkoutRequest(), id: ref.id, uid: "another-owner" });
      await expect(handleSaveAsTemplate(TEST_UID, buildWorkoutRequest())).resolves.toMatchObject({ id: TEMPLATE_ID });
      await expect(handleSaveAsTemplate(TEST_UID, { ...buildWorkoutRequest(), overwriteTemplateId: ref.id }))
        .rejects.toMatchObject({ code: "failed-precondition" });
      expect((await ref.get()).get("uid")).toBe("another-owner");
    });

    it("rejects confirmation when the matching template has been deleted", async () => {
      await createTestUser();
      await expect(handleSaveAsTemplate(TEST_UID, { ...buildWorkoutRequest(), overwriteTemplateId: TEMPLATE_ID }))
        .rejects.toMatchObject({ code: "failed-precondition" });
    });

    it("concurrent first saves cannot create duplicate templates", async () => {
      await createTestUser();
      const results = await Promise.allSettled([
        handleSaveAsTemplate(TEST_UID, buildWorkoutRequest()),
        handleSaveAsTemplate(TEST_UID, buildWorkoutRequest({ id: "template-second" })),
      ]);
      expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
      expect(results.find((result) => result.status === "rejected")).toMatchObject({ reason: { code: "already-exists" } });
    });

    it("saves a workout as a template for an existing user", async () => {
      await createTestUser();

      const request = buildWorkoutRequest();

      const result = await handleSaveAsTemplate(TEST_UID, request);

      expect(result).toEqual(request);

      const templateSnap = await db.doc(`templates/${TEMPLATE_ID}`).get();

      expect(templateSnap.exists).toBe(true);

      const template = templateSnap.data();

      expect(template).toMatchObject({
        id: TEMPLATE_ID,
        uid: TEST_UID,
        name: "Push Day Template",
        workoutType: "strength",
        notes: "Saved from workout history",
        exercises: request.exercises,
      });

      expect(template?.createdAt).toBeInstanceOf(Timestamp);
      expect(template?.updatedAt).toBeInstanceOf(Timestamp);
      expect(template?.completedAt).toBeInstanceOf(Timestamp);
    });

    it("defaults workoutType to other when missing", async () => {
      await createTestUser();

      const request = buildWorkoutRequest({
        workoutType: undefined,
      });

      await handleSaveAsTemplate(TEST_UID, request);

      const templateSnap = await db.doc(`templates/${TEMPLATE_ID}`).get();
      const template = templateSnap.data();

      expect(template?.workoutType).toBe("other");
    });

    it("defaults notes to an empty string when missing", async () => {
      await createTestUser();

      const request = buildWorkoutRequest({
        notes: undefined,
      });

      await handleSaveAsTemplate(TEST_UID, request);

      const templateSnap = await db.doc(`templates/${TEMPLATE_ID}`).get();
      const template = templateSnap.data();

      expect(template?.notes).toBe("");
    });

    it("throws not-found when the user does not exist", async () => {
      const request = buildWorkoutRequest();

      await expect(handleSaveAsTemplate(TEST_UID, request)).rejects.toMatchObject({
        code: "not-found",
        message: "User not found.",
      });
    });

    it("does not create a template when the user does not exist", async () => {
      const request = buildWorkoutRequest();

      await expect(handleSaveAsTemplate(TEST_UID, request)).rejects.toBeInstanceOf(HttpsError);

      const templateSnap = await db.doc(`templates/${TEMPLATE_ID}`).get();

      expect(templateSnap.exists).toBe(false);
    });
  });

  describe("handleSetTemplateDays", () => {
    const saveTemplate = (id: string, weekdays?: number[], uid = TEST_UID) =>
      db.doc(`templates/${id}`).set({ id, uid, name: id, ...(weekdays && { weekdays }) });
    const getDays = async (id: string) => (await db.doc(`templates/${id}`).get()).get("weekdays");

    it("saves the days in order without repeats, and clears them", async () => {
      await saveTemplate(TEMPLATE_ID);

      await handleSetTemplateDays(TEST_UID, { id: TEMPLATE_ID, weekdays: [4, 1, 4] });
      expect(await getDays(TEMPLATE_ID)).toEqual([1, 4]);

      await handleSetTemplateDays(TEST_UID, { id: TEMPLATE_ID, weekdays: [] });
      expect(await getDays(TEMPLATE_ID)).toEqual([]);
    });

    it("moves a day from the user's other template but not from another user's", async () => {
      await saveTemplate(TEMPLATE_ID, [1]);
      await saveTemplate("template-second", [2, 5]);
      await saveTemplate("template-other-owner", [2], "another-owner");

      await handleSetTemplateDays(TEST_UID, { id: TEMPLATE_ID, weekdays: [1, 2] });

      expect(await getDays(TEMPLATE_ID)).toEqual([1, 2]);
      expect(await getDays("template-second")).toEqual([5]);
      expect(await getDays("template-other-owner")).toEqual([2]);
    });

    it("gives a day to only one template when two are saved at the same time", async () => {
      await saveTemplate(TEMPLATE_ID);
      await saveTemplate("template-second");

      await Promise.all([TEMPLATE_ID, "template-second"].map((id) =>
        handleSetTemplateDays(TEST_UID, { id, weekdays: [3] })));

      expect([...await getDays(TEMPLATE_ID), ...await getDays("template-second")]).toEqual([3]);
    });

    it("rejects missing templates and templates owned by someone else", async () => {
      await saveTemplate("template-other-owner", [2], "another-owner");

      for (const id of ["template-other-owner", "missing-template-id"]) {
        await expect(handleSetTemplateDays(TEST_UID, { id, weekdays: [1] })).rejects.toMatchObject({ code: "not-found" });
      }
      expect(await getDays("template-other-owner")).toEqual([2]);
    });

    it("keeps the days when the template is overwritten", async () => {
      await createTestUser();
      await handleSaveAsTemplate(TEST_UID, buildWorkoutRequest());
      await handleSetTemplateDays(TEST_UID, { id: TEMPLATE_ID, weekdays: [1, 4] });

      await handleSaveAsTemplate(TEST_UID, buildWorkoutRequest({ overwriteTemplateId: TEMPLATE_ID, notes: "New" }));

      expect(await getDays(TEMPLATE_ID)).toEqual([1, 4]);
    });
  });

  describe("handleDeleteTemplate", () => {
    it("deletes an existing template and returns true", async () => {
      await db.doc(`templates/${TEMPLATE_ID}`).set({
        id: TEMPLATE_ID,
        uid: TEST_UID,
        name: "Push Day Template",
        workoutType: "strength",
        notes: "",
        exercises: [],
        createdAt: Timestamp.now(),
        updatedAt: Timestamp.now(),
        completedAt: Timestamp.now(),
      });

      const result = await handleDeleteTemplate(TEST_UID, TEMPLATE_ID);

      expect(result).toBe(true);

      const templateSnap = await db.doc(`templates/${TEMPLATE_ID}`).get();

      expect(templateSnap.exists).toBe(false);
    });

    it("returns false when deleting a non-existing template", async () => {
      const result = await handleDeleteTemplate(TEST_UID, "missing-template-id");

      expect(result).toBe(false);
    });
  });
});
