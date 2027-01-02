import { v4 as uuidv4 } from "uuid";
import { mmkvStorage } from "@/stores/mmkv-storage-wrapper";
import { cancelDurationTimerNotification } from "@/services/notification-service";
import { useAppVersionStore } from "@/stores/app-version-store";
jest.mock("expo-application", () => ({ nativeApplicationVersion: "1.0.0" }));
import { queueCompletedWorkoutForAppleHealth } from "@/services/apple-health-service";
import { saveAsTemplate } from "@/services/template-service";
import { useWorkoutStore } from "@/stores/workout-store";
import { resetWorkoutStore } from "../../test-utils/reset-workout-store";
import {
  makeActiveWorkoutDraft,
  makeCompleteWorkoutResponse,
  makeExercises,
  makeInitialWorkout,
} from "../../test-utils/workout-fixtures";

jest.mock("@/services/apple-health-service", () => ({ queueCompletedWorkoutForAppleHealth: jest.fn() }));

jest.mock("@/services/template-service", () => ({ saveAsTemplate: jest.fn() }));

jest.mock("@/services/workout-service", () => ({
  createCompleteWorkout: jest.fn(),
}));

import { createCompleteWorkout } from "@/services/workout-service";

jest.mock("@/services/notification-service", () => ({ cancelDurationTimerNotification: jest.fn().mockResolvedValue(undefined) }));

const connectionError = () => Object.assign(new Error("internal"), { code: "functions/internal" });

describe("superset progression", () => {
  const draft = () => ({ ...makeActiveWorkoutDraft(), exercises: ["a", "b", "c"].map((id, index) => ({
    ...makeExercises()[0], id, supersetId: index < 2 ? "pair" : undefined,
    sets: [{ id: `${id}1` }, { id: `${id}2` }],
  })) });
  const complete = (exerciseId: string, setId: string) => useWorkoutStore.getState().completeCurrentSet({
    workoutId: "session-1", exerciseId, setId,
  });
  beforeEach(() => {
    resetWorkoutStore();
    useWorkoutStore.setState({ activeWorkoutDraft: draft(), durationSetTimer: null });
    jest.clearAllMocks();
  });

  test("alternates each round, then finishes standalone sets and the workout", () => {
    for (const [exerciseId, setId, nextIndex] of [
      ["a", "a1", 1], ["b", "b1", 0], ["a", "a2", 1], ["b", "b2", 2], ["c", "c1", 2], ["c", "c2", 2],
    ] as const) {
      expect(complete(exerciseId, setId).completedSet).toBe(true);
      expect(useWorkoutStore.getState().currentExerciseIndex).toBe(nextIndex);
      expect(useWorkoutStore.getState().isWorkoutComplete).toBe(setId === "c2");
    }
  });

  test("rejects duplicate and delayed taps even after returning to the same exercise", () => {
    complete("a", "a1");
    expect(complete("a", "a1").completedSet).toBe(false);
    complete("b", "b1");
    expect(complete("a", "a1").completedSet).toBe(false);
    expect(useWorkoutStore.getState().workoutProgress?.a.sets).toEqual([{ id: "a1" }]);
    expect(useWorkoutStore.getState().completeCurrentSet({ workoutId: "old", exerciseId: "a", setId: "a2" }).completedSet).toBe(false);
  });

  test("honors manual selection and catches up unfinished rounds afterward", () => {
    useWorkoutStore.getState().setCurrentExerciseIndex(1);
    complete("b", "b1");
    expect(useWorkoutStore.getState().currentExerciseIndex).toBe(0);
    useWorkoutStore.getState().setCurrentExerciseIndex(1);
    complete("b", "b2");
    expect(useWorkoutStore.getState().currentExerciseIndex).toBe(0);
    complete("a", "a1");
    expect(useWorkoutStore.getState().currentExerciseIndex).toBe(0);
    complete("a", "a2");
    expect(useWorkoutStore.getState().currentExerciseIndex).toBe(2);
  });

  test("rehydrates a partially completed pair and resumes without repeating sets", async () => {
    complete("a", "a1");
    const saved = await mmkvStorage.getItem("workout-store");
    resetWorkoutStore();
    await mmkvStorage.setItem("workout-store", saved!);
    await useWorkoutStore.persist.rehydrate();
    expect(useWorkoutStore.getState().currentExerciseIndex).toBe(1);
    expect(complete("b", "b1").completedSet).toBe(true);
    expect(useWorkoutStore.getState().currentExerciseIndex).toBe(0);
    expect(useWorkoutStore.getState().workoutProgress?.a.sets).toEqual([{ id: "a1" }]);
  });

  test("clears only the completed set's timer when advancing", () => {
    const timer = { exerciseId: "a", setId: "a1", status: "running" as const, startedAtMs: 1,
      expiresAtMs: 1000, durationSeconds: 30, pausedRemainingSeconds: null, notificationId: "notification" };
    useWorkoutStore.setState({ durationSetTimer: timer });
    complete("a", "a1");
    expect(useWorkoutStore.getState().durationSetTimer).toBeNull();
    expect(cancelDurationTimerNotification).toHaveBeenCalledWith("notification");
    useWorkoutStore.setState({ durationSetTimer: { ...timer, setId: "a2" } });
    complete("b", "b1");
    expect(useWorkoutStore.getState().durationSetTimer?.setId).toBe("a2");
  });
});

describe("workout-store", () => {
  beforeEach(() => {
    resetWorkoutStore();
    useAppVersionStore.setState({ policies: {}, dismissals: {}, promptVisible: false });
    jest.clearAllMocks();
  });

  it("sets initial workout", () => {
    const payload = makeInitialWorkout();

    useWorkoutStore.getState().setInitialWorkout(payload);

    const state = useWorkoutStore.getState();
    expect(state.initialWorkout).toEqual({ ...payload, exercises: payload.exercises.map((exercise) => ({ ...exercise, units: exercise.metricType === "weight_reps" ? "lbs" : null })) });
  });

  it("starts workout and sets active workout draft", () => {
    const exercises = makeExercises();

    useWorkoutStore.getState().startWorkout({
      name: "Strength Workout",
      sessionId: "session-1",
      uid: "user-1",
      exercises,
      workoutType: "strength",
    });

    const state = useWorkoutStore.getState();
    expect(state.activeWorkoutDraft).toMatchObject({
      sessionId: "session-1",
      uid: "user-1",
      exercises: exercises.map((exercise) => ({ ...exercise, units: exercise.metricType === "weight_reps" ? "lbs" : null })),
      status: "active",
      workoutType: "strength",
    });
  });

  it("updates workout progress and marks workout complete when all exercises are completed", () => {
    const activeWorkoutDraft = makeActiveWorkoutDraft();

    useWorkoutStore.setState({
      activeWorkoutDraft,
      workoutProgress: {},
    });

    useWorkoutStore.getState().updateWorkoutProgress({
      exerciseId: activeWorkoutDraft.exercises[0].id,
      sets: activeWorkoutDraft.exercises[0].sets,
      completed: true,
    });

    expect(useWorkoutStore.getState().isWorkoutComplete).toBe(false);

    useWorkoutStore.getState().updateWorkoutProgress({
      exerciseId: activeWorkoutDraft.exercises[1].id,
      sets: activeWorkoutDraft.exercises[1].sets,
      completed: true,
    });

    expect(useWorkoutStore.getState().isWorkoutComplete).toBe(true);
  });

  it("updates current exercise index", () => {
    useWorkoutStore.getState().setCurrentExerciseIndex(1);
    expect(useWorkoutStore.getState().currentExerciseIndex).toBe(1);
  });

  it("logs workout and stores response data", async () => {
    const response = makeCompleteWorkoutResponse();
    (createCompleteWorkout as jest.Mock).mockResolvedValue(response);

    useWorkoutStore.setState({
      activeWorkoutDraft: {
        ...makeActiveWorkoutDraft(),
        name: "Upper Body",
        notes: "Felt strong",
      } as any,
    });

    const result = await useWorkoutStore.getState().logWorkout(420);

    expect(createCompleteWorkout).toHaveBeenCalledWith({
      sessionId: "session-1",
      name: "Upper Body",
      duration: 420,
      finishedAtMs: expect.any(Number),
      exercises: expect.any(Array),
      notes: "Felt strong",
      workoutType: "strength",
    });

    expect(result).toEqual(response);
    expect(useWorkoutStore.getState().duration).toBe(420);
    expect(useWorkoutStore.getState().completeWorkoutResponse).toEqual(response);
    expect(useWorkoutStore.getState().activeWorkoutDraft?.status).toBe("finishing");
    expect(useWorkoutStore.getState().isLoggingWorkout).toBe(false);
  });

  it("saves a renamed workout with its sets, notes, and crew link intact", async () => {
    (createCompleteWorkout as jest.Mock).mockResolvedValue(makeCompleteWorkoutResponse());
    const draft = {
      ...makeActiveWorkoutDraft(),
      name: "Push Day",
      notes: "Felt strong",
      crewWorkout: { crewId: "crew-1", weekId: "2026-12-28", pickId: "pick-1" },
    };
    const workoutProgress = { [draft.exercises[0].id]: { sets: draft.exercises[0].sets, completed: true } };
    useWorkoutStore.setState({ activeWorkoutDraft: draft as any, workoutProgress: workoutProgress as any });

    const { updateWorkout } = useWorkoutStore.getState();
    updateWorkout({ sessionId: draft.sessionId, uid: draft.uid, exercises: draft.exercises as any, name: "Upper Body" });
    // A later edit that leaves the name out must not undo the rename.
    updateWorkout({ sessionId: draft.sessionId, uid: draft.uid, exercises: draft.exercises as any });

    expect(useWorkoutStore.getState().workoutProgress).toEqual(workoutProgress);
    expect(useWorkoutStore.getState().activeWorkoutDraft?.startedAtMs).toBe(draft.startedAtMs);

    await useWorkoutStore.getState().logWorkout(420);
    expect(createCompleteWorkout).toHaveBeenCalledWith(
      expect.objectContaining({ name: "Upper Body", notes: "Felt strong", crewWorkout: draft.crewWorkout }),
    );
  });

  it("clears workout state", () => {
    useWorkoutStore.setState({
      initialWorkout: makeInitialWorkout(),
      activeWorkoutDraft: makeActiveWorkoutDraft() as any,
      workoutProgress: { "exercise-1": { sets: [], completed: true } },
      isWorkoutComplete: true,
      currentExerciseIndex: 1,
      duration: 300,
      completeWorkoutResponse: makeCompleteWorkoutResponse() as any,
    });

    useWorkoutStore.getState().clearWorkout();

    const state = useWorkoutStore.getState();
    expect(state.initialWorkout).toBeNull();
    expect(state.activeWorkoutDraft).toBeNull();
    expect(state.workoutProgress).toBeNull();
    expect(state.isWorkoutComplete).toBe(false);
    expect(state.currentExerciseIndex).toBe(0);
    expect(state.duration).toBeUndefined();
    expect(state.completeWorkoutResponse).toBeUndefined();
  });

  it("normalizes a resumed legacy draft before completion without modifying its source", async () => {
    const draft = makeActiveWorkoutDraft();
    useWorkoutStore.setState({ activeWorkoutDraft: draft as any });
    (createCompleteWorkout as jest.Mock).mockResolvedValue(makeCompleteWorkoutResponse());
    await useWorkoutStore.getState().logWorkout(10);
    expect((createCompleteWorkout as jest.Mock).mock.calls[0][0].exercises.map((e: any) => e.units)).toEqual(["lbs", null]);
    expect(draft.exercises[0]).not.toHaveProperty("units");
  });
  it("retains the active draft and clears loading when save fails", async () => {
    const draft = makeActiveWorkoutDraft();
    useWorkoutStore.setState({ activeWorkoutDraft: draft as any });
    (createCompleteWorkout as jest.Mock).mockRejectedValue(new Error("Network failure"));
    await expect(useWorkoutStore.getState().logWorkout(10)).rejects.toThrow("Network failure");
    expect(useWorkoutStore.getState().activeWorkoutDraft).toEqual(draft);
    expect(useWorkoutStore.getState().isLoggingWorkout).toBe(false);
  });
  it("keeps the first finish time and duration when a lost connection is retried", async () => {
    const clock = jest.spyOn(Date, "now").mockReturnValue(1_000_000);
    useWorkoutStore.setState({ activeWorkoutDraft: makeActiveWorkoutDraft() as any });
    jest.mocked(createCompleteWorkout).mockRejectedValueOnce(connectionError());
    await expect(useWorkoutStore.getState().logWorkout(420)).rejects.toThrow("internal");
    expect(useWorkoutStore.getState().activeWorkoutDraft).toMatchObject({
      status: "active", finishedAtMs: 1_000_000, finishedDurationSec: 420,
    });

    clock.mockReturnValue(9_000_000);
    jest.mocked(createCompleteWorkout).mockResolvedValueOnce(makeCompleteWorkoutResponse() as any);
    await useWorkoutStore.getState().logWorkout(9999);
    clock.mockRestore();

    expect(createCompleteWorkout).toHaveBeenLastCalledWith(expect.objectContaining({ duration: 420, finishedAtMs: 1_000_000 }));
    expect(queueCompletedWorkoutForAppleHealth).toHaveBeenLastCalledWith(expect.anything(), 420, 1_000_000);
    expect(useWorkoutStore.getState().duration).toBe(420);
  });
  it("uses a new finish time after the user keeps training", async () => {
    const draft = makeActiveWorkoutDraft();
    useWorkoutStore.setState({ activeWorkoutDraft: { ...draft, finishedAtMs: 5, finishedDurationSec: 420 } as any });
    useWorkoutStore.getState().reopenFinishedWorkout();
    expect(useWorkoutStore.getState().activeWorkoutDraft).toEqual(draft);
    jest.mocked(createCompleteWorkout).mockResolvedValueOnce(makeCompleteWorkoutResponse() as any);
    await useWorkoutStore.getState().logWorkout(600);
    const request = jest.mocked(createCompleteWorkout).mock.lastCall![0];
    expect(request.duration).toBe(600);
    expect(request.finishedAtMs).toBeGreaterThan(5);
  });
  it("does not bring back a workout the user exited while it was saving", async () => {
    useWorkoutStore.setState({ activeWorkoutDraft: makeActiveWorkoutDraft() as any });
    jest.mocked(createCompleteWorkout).mockImplementationOnce(async () => {
      useWorkoutStore.getState().clearWorkout();
      return makeCompleteWorkoutResponse() as any;
    });
    expect(await useWorkoutStore.getState().logWorkout(60)).toBeUndefined();
    expect(useWorkoutStore.getState().activeWorkoutDraft).toBeNull();
  });
  it("does not leave logging enabled when no draft exists", async () => {
    await expect(useWorkoutStore.getState().logWorkout(10)).rejects.toThrow("no active workout");
    expect(useWorkoutStore.getState().isLoggingWorkout).toBe(false);
  });

  it("passes explicit overwrite confirmation to the service", async () => {
    (saveAsTemplate as jest.Mock).mockResolvedValue({ id: "existing" });
    await useWorkoutStore.getState().saveWorkoutAsTemplate(makeInitialWorkout(), "existing");
    expect(saveAsTemplate).toHaveBeenLastCalledWith(expect.objectContaining({ overwriteTemplateId: "existing" }));
  });

  it("normalizes legacy exercises when saving a template without mutating the source", async () => {
    const template = { id: "t1", ...makeInitialWorkout() };
    (saveAsTemplate as jest.Mock).mockResolvedValue({ id: "t1-template" });
    await useWorkoutStore.getState().saveWorkoutAsTemplate(template);
    expect((saveAsTemplate as jest.Mock).mock.calls[0][0].exercises.map((e: any) => e.units)).toEqual(["lbs", null]);
    expect(template.exercises[0]).not.toHaveProperty("units");
  });
});


test("only successful BuiltMode completion queues an Apple Health export", async () => {
  const draft = makeActiveWorkoutDraft();
  useWorkoutStore.setState({ activeWorkoutDraft: draft });
  jest.mocked(queueCompletedWorkoutForAppleHealth).mockClear();
  jest.mocked(createCompleteWorkout).mockRejectedValueOnce(new Error("Offline"));
  await expect(useWorkoutStore.getState().logWorkout(60)).rejects.toThrow("Offline");
  expect(queueCompletedWorkoutForAppleHealth).not.toHaveBeenCalled();
  jest.mocked(createCompleteWorkout).mockResolvedValueOnce(makeCompleteWorkoutResponse() as any);
  await useWorkoutStore.getState().logWorkout(60);
  expect(queueCompletedWorkoutForAppleHealth).toHaveBeenCalledWith(draft, 60, expect.any(Number));
});

test("a queue storage failure cannot fail a completed BuiltMode workout", async () => {
  useWorkoutStore.setState({ activeWorkoutDraft: makeActiveWorkoutDraft() });
  const response = makeCompleteWorkoutResponse();
  jest.mocked(createCompleteWorkout).mockResolvedValueOnce(response as any);
  jest.mocked(queueCompletedWorkoutForAppleHealth).mockImplementationOnce(() => { throw new Error("Storage unavailable"); });
  const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
  expect(await useWorkoutStore.getState().logWorkout(60)).toEqual(response);
  expect(useWorkoutStore.getState().activeWorkoutDraft?.status).toBe("finishing");
  warn.mockRestore();
});


test("required update prevents a new session but allows the existing workout to finish", async () => {
  const existing = makeActiveWorkoutDraft();
  useWorkoutStore.setState({ activeWorkoutDraft: existing });
  useAppVersionStore.getState().setPolicy("ios", {
    latestVersion: "2.0.0", minimumSupportedVersion: "2.0.0",
    storeUrl: "https://apps.apple.com/us/app/builtmode/id6785689135",
  });
  useWorkoutStore.getState().startWorkout({ name: "New", sessionId: "new", uid: "u1", exercises: [], workoutType: "strength" });
  expect(useWorkoutStore.getState().activeWorkoutDraft).toEqual(existing);
  useWorkoutStore.getState().updateWorkout({ sessionId: existing.sessionId, uid: existing.uid, exercises: existing.exercises, notes: "Still editable" });
  expect(useWorkoutStore.getState().activeWorkoutDraft?.notes).toBe("Still editable");
  const response = makeCompleteWorkoutResponse();
  jest.mocked(createCompleteWorkout).mockResolvedValueOnce(response as any);
  expect(await useWorkoutStore.getState().logWorkout(60)).toEqual(response);
  expect(useWorkoutStore.getState().activeWorkoutDraft?.status).toBe("finishing");
  useWorkoutStore.getState().clearWorkout();
  useWorkoutStore.getState().startWorkout({ name: "New", sessionId: "new", uid: "u1", exercises: [], workoutType: "strength" });
  expect(useWorkoutStore.getState().activeWorkoutDraft).toBeNull();
  useAppVersionStore.setState({ policies: {} });
});


describe("active superset editing", () => {
  const timer = { exerciseId: "a", setId: "a2", status: "paused" as const, startedAtMs: null,
    expiresAtMs: null, durationSeconds: 30, pausedRemainingSeconds: 20, notificationId: "timer-note" };
  const edit = (action: Parameters<ReturnType<typeof useWorkoutStore.getState>["editActiveWorkout"]>[1]) =>
    useWorkoutStore.getState().editActiveWorkout("session-1", action);
  const pair = () => edit({ kind: "createSuperset", exerciseIds: ["a", "b"], fillMissingSets: false });
  const groupId = () => useWorkoutStore.getState().activeWorkoutDraft!.exercises.find((exercise) => exercise.id === "a")!.supersetId!;
  beforeEach(() => {
    resetWorkoutStore();
    jest.clearAllMocks();
    let nextId = 0;
    jest.mocked(uuidv4).mockImplementation(() => `edit-${nextId++}` as any);
    useWorkoutStore.setState({ durationSetTimer: null, activeWorkoutDraft: { ...makeActiveWorkoutDraft(), notes: "Keep workout note",
      exercises: ["a", "c", "b"].map((id) => ({ ...makeExercises()[0], id, notes: `Note ${id}`,
        sets: [{ id: `${id}1`, weight: 10 }, { id: `${id}2`, weight: 20 }] })) } });
  });

  test("pairing preserves selected identity, notes, and unrelated progress", () => {
    useWorkoutStore.setState({ currentExerciseIndex: 2, workoutProgress: { c: { sets: [{ id: "c1" }], completed: false } } });
    expect(pair()).toBeNull();
    const state = useWorkoutStore.getState();
    expect(state.activeWorkoutDraft?.exercises.map((exercise) => exercise.id)).toEqual(["a", "b", "c"]);
    expect(state.currentExerciseIndex).toBe(1);
    expect(state.activeWorkoutDraft?.notes).toBe("Keep workout note");
    expect(state.workoutProgress?.c.sets).toEqual([{ id: "c1" }]);
  });

  test.each(["progress", "timer"])("rejects pairing when a member gains %s before confirmation", (restriction) => {
    if (restriction === "progress") useWorkoutStore.setState({ workoutProgress: { b: { sets: [{ id: "b1" }], completed: false } } });
    else useWorkoutStore.setState({ durationSetTimer: { ...timer, exerciseId: "b", setId: "b1" } });
    const before = useWorkoutStore.getState();
    expect(pair()).toMatch(/no completed sets or duration timer/);
    expect(useWorkoutStore.getState()).toBe(before);
  });

  test("adding rounds reopens completed members and removing unused rounds recomputes completion", () => {
    pair();
    const draft = useWorkoutStore.getState().activeWorkoutDraft!;
    useWorkoutStore.setState({ isWorkoutComplete: true,
      workoutProgress: Object.fromEntries(draft.exercises.map((exercise) => [exercise.id, { sets: exercise.sets, completed: true }])) });
    expect(edit({ kind: "addRound", supersetId: groupId() })).toBeNull();
    expect(useWorkoutStore.getState().isWorkoutComplete).toBe(false);
    expect(useWorkoutStore.getState().workoutProgress?.a.completed).toBe(false);
    expect(useWorkoutStore.getState().activeWorkoutDraft?.exercises[0].sets).toHaveLength(3);
    expect(edit({ kind: "removeRound", supersetId: groupId() })).toBeNull();
    expect(useWorkoutStore.getState().isWorkoutComplete).toBe(true);
  });

  test.each(["progress", "timer"])("last-round removal protects %s", (restriction) => {
    pair();
    if (restriction === "progress") useWorkoutStore.setState({ workoutProgress: { b: { sets: [{ id: "b2" }], completed: false } } });
    else useWorkoutStore.setState({ durationSetTimer: timer });
    const before = useWorkoutStore.getState();
    expect(edit({ kind: "removeRound", supersetId: groupId() })).toMatch(/cannot be removed/);
    expect(useWorkoutStore.getState()).toBe(before);
  });

  test("separating retains progress and an attached timer", () => {
    pair();
    useWorkoutStore.setState({ durationSetTimer: timer, workoutProgress: { a: { sets: [{ id: "a1", weight: 10 }], completed: false } } });
    expect(edit({ kind: "separate", supersetId: groupId() })).toBeNull();
    expect(useWorkoutStore.getState().activeWorkoutDraft?.exercises.every((exercise) => !exercise.supersetId)).toBe(true);
    expect(useWorkoutStore.getState().workoutProgress?.a.sets).toEqual([{ id: "a1", weight: 10 }]);
    expect(useWorkoutStore.getState().durationSetTimer).toEqual(timer);
    expect(cancelDurationTimerNotification).not.toHaveBeenCalled();
  });

  test("deleting a member requires confirmation and preserves the surviving partner", () => {
    pair();
    useWorkoutStore.setState({ currentExerciseIndex: 1, durationSetTimer: timer,
      workoutProgress: { a: { sets: [{ id: "a1" }], completed: false }, b: { sets: [{ id: "b1" }], completed: false } } });
    expect(edit({ kind: "deleteExercise", exerciseId: "a" })).toMatch(/Confirm/);
    expect(edit({ kind: "deleteExercise", exerciseId: "a", confirmed: true })).toBeNull();
    expect(useWorkoutStore.getState().currentExerciseIndex).toBe(0);
    expect(useWorkoutStore.getState().activeWorkoutDraft?.exercises[0]).toMatchObject({ id: "b", notes: "Note b" });
    expect(useWorkoutStore.getState().activeWorkoutDraft?.exercises[0].supersetId).toBeUndefined();
    expect(useWorkoutStore.getState().workoutProgress?.b.sets).toEqual([{ id: "b1" }]);
    expect(useWorkoutStore.getState().workoutProgress?.a).toBeUndefined();
    expect(useWorkoutStore.getState().durationSetTimer).toBeNull();
    expect(cancelDurationTimerNotification).toHaveBeenCalledWith("timer-note");
  });

  test("group deletion retains unrelated timers and keeps selection valid", () => {
    pair();
    useWorkoutStore.setState({ durationSetTimer: { ...timer, exerciseId: "c", setId: "c1" } });
    const id = groupId();
    expect(edit({ kind: "deleteGroup", supersetId: id })).toMatch(/Confirm/);
    expect(edit({ kind: "deleteGroup", supersetId: id, confirmed: true })).toBeNull();
    expect(useWorkoutStore.getState().activeWorkoutDraft?.exercises.map((exercise) => exercise.id)).toEqual(["c"]);
    expect(useWorkoutStore.getState().currentExerciseIndex).toBe(0);
    expect(useWorkoutStore.getState().durationSetTimer?.exerciseId).toBe("c");
    expect(cancelDurationTimerNotification).not.toHaveBeenCalled();
  });

  test("metric changes preserve round count and reject recorded progress or timers", () => {
    pair();
    expect(edit({ kind: "changeMetric", exerciseId: "a", metricType: "duration" })).toBeNull();
    expect(useWorkoutStore.getState().activeWorkoutDraft?.exercises[0].sets).toHaveLength(2);
    expect(useWorkoutStore.getState().activeWorkoutDraft?.exercises[1].sets[0].weight).toBe(10);
    useWorkoutStore.setState({ workoutProgress: { a: { sets: [useWorkoutStore.getState().activeWorkoutDraft!.exercises[0].sets[0]], completed: false } } });
    expect(edit({ kind: "changeMetric", exerciseId: "a", metricType: "distance" })).toMatch(/cannot be changed/);
    useWorkoutStore.setState({ durationSetTimer: { ...timer, exerciseId: "b", setId: "b1" } });
    expect(edit({ kind: "changeMetric", exerciseId: "b", metricType: "distance" })).toMatch(/cannot be changed/);
  });

  test("adds an exercise to an unstarted superset and keeps the rest together when one is deleted", () => {
    pair();
    expect(edit({ kind: "addToSuperset", supersetId: groupId(), exerciseIds: ["c"], fillMissingSets: false })).toBeNull();
    const members = () => useWorkoutStore.getState().activeWorkoutDraft!.exercises;
    expect(members().map((exercise) => exercise.id)).toEqual(["a", "b", "c"]);
    expect(new Set(members().map((exercise) => exercise.supersetId))).toEqual(new Set([groupId()]));

    useWorkoutStore.setState({ workoutTimer: { id: "rest", revision: 0, workoutId: "session-1", kind: "rest",
      label: "Superset rest", endsAtMs: Date.now() + 60000, pausedSeconds: 0, exerciseId: "c", supersetId: groupId() } });
    expect(edit({ kind: "deleteExercise", exerciseId: "c" })).toBeNull();
    expect(members().every((exercise) => exercise.supersetId === groupId())).toBe(true);
    expect(useWorkoutStore.getState().workoutTimer?.id).toBe("rest");
    expect(edit({ kind: "deleteExercise", exerciseId: "b" })).toBeNull();
    expect(members()[0].supersetId).toBeUndefined();
    expect(useWorkoutStore.getState().workoutTimer).toBeNull();
  });

  test.each(["progress", "timer"])("rejects adding to a superset that has %s", (restriction) => {
    pair();
    if (restriction === "progress") useWorkoutStore.setState({ workoutProgress: { b: { sets: [{ id: "b1" }], completed: false } } });
    else useWorkoutStore.setState({ durationSetTimer: timer });
    const before = useWorkoutStore.getState();
    expect(edit({ kind: "addToSuperset", supersetId: groupId(), exerciseIds: ["c"], fillMissingSets: false })).toMatch(/has started/);
    expect(useWorkoutStore.getState()).toBe(before);
  });

  test("rejects stale sessions, finishing sessions, and edits during saving", () => {
    const action = { kind: "createSuperset" as const, exerciseIds: ["a", "b"], fillMissingSets: false };
    expect(useWorkoutStore.getState().editActiveWorkout("old-session", action)).toMatch(/no longer/);
    useWorkoutStore.setState({ isLoggingWorkout: true });
    expect(edit(action)).toMatch(/no longer/);
    useWorkoutStore.setState({ isLoggingWorkout: false, activeWorkoutDraft: { ...useWorkoutStore.getState().activeWorkoutDraft!, status: "finishing" } });
    expect(edit(action)).toMatch(/no longer/);
  });
});

describe("floating workout timer", () => {
  const store = () => useWorkoutStore.getState();
  const complete = (exerciseId: string, setId: string) => store().completeCurrentSet({ workoutId: "session-1", exerciseId, setId });
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(100000);
    resetWorkoutStore();
    let id = 0;
    jest.mocked(uuidv4).mockImplementation(() => `timer-${id++}` as any);
    useWorkoutStore.setState({ activeWorkoutDraft: makeActiveWorkoutDraft() });
    jest.clearAllMocks();
  });
  afterEach(() => jest.useRealTimers());

  test("manual timer survives unconfigured completion and stops at workout completion", () => {
    store().startManualTimer(120);
    const timer = store().workoutTimer;
    complete("exercise-1", "set-1");
    expect(store().workoutTimer).toBe(timer);
    complete("exercise-2", "set-1");
    expect(store().workoutTimer).toBeNull();
    store().startManualTimer(60);
    expect(store().workoutTimer).toBeNull();
  });

  test("configured rest replaces manual timer and ignores duplicate completions", () => {
    const draft = makeActiveWorkoutDraft();
    draft.exercises[0].restSeconds = 90;
    draft.exercises[0].sets = [draft.exercises[0].sets[0], { ...draft.exercises[0].sets[0], id: "set-2" }];
    useWorkoutStore.setState({ activeWorkoutDraft: draft });
    store().startManualTimer(300);
    const manual = store().workoutTimer!;
    store().attachTimerNotification(manual.id, manual.revision, "old-alert");
    complete("exercise-1", "set-1");
    expect(store().workoutTimer).toMatchObject({ kind: "rest", endsAtMs: 190000, label: "Bench Press", totalSeconds: 90 });
    expect(cancelDurationTimerNotification).toHaveBeenCalledWith("old-alert");
    const rest = store().workoutTimer;
    complete("exercise-1", "set-1");
    expect(store().workoutTimer).toBe(rest);
    store().adjustWorkoutTimer(15);
    expect(store().workoutTimer!.endsAtMs).toBe(205000);
    expect(store().activeWorkoutDraft!.exercises[0].restSeconds).toBe(90);
  });

  test("total length follows start and adjustments for the progress bar", () => {
    store().startManualTimer(300);
    expect(store().workoutTimer!.totalSeconds).toBe(300);
    store().adjustWorkoutTimer(15);
    expect(store().workoutTimer!.totalSeconds).toBe(315);
    store().pauseWorkoutTimer();
    store().adjustWorkoutTimer(-15);
    expect(store().workoutTimer).toMatchObject({ totalSeconds: 300, pausedSeconds: 300 });
  });

  test("finishing an exercise ends its rest without starting another", () => {
    const draft = makeActiveWorkoutDraft();
    draft.exercises[0].restSeconds = 90;
    draft.exercises[0].sets = [draft.exercises[0].sets[0], { ...draft.exercises[0].sets[0], id: "set-2" }];
    useWorkoutStore.setState({ activeWorkoutDraft: draft });
    complete("exercise-1", "set-1");
    const rest = store().workoutTimer!;
    store().attachTimerNotification(rest.id, rest.revision, "rest-alert");
    complete("exercise-1", "set-2");
    expect(store().workoutTimer).toBeNull();
    expect(cancelDurationTimerNotification).toHaveBeenCalledWith("rest-alert");
  });

  test("finishing an exercise keeps a manual timer running", () => {
    const draft = makeActiveWorkoutDraft();
    draft.exercises[0].restSeconds = 90;
    useWorkoutStore.setState({ activeWorkoutDraft: draft });
    store().startManualTimer(300);
    const manual = store().workoutTimer;
    complete("exercise-1", "set-1");
    expect(store().workoutTimer).toBe(manual);
  });

  test("only a complete superset round replaces the timer", () => {
    const draft = makeActiveWorkoutDraft();
    draft.exercises = draft.exercises.map((exercise) => ({ ...exercise, supersetId: "pair",
      supersetRestSeconds: 90, sets: [{ id: `${exercise.id}-1` }, { id: `${exercise.id}-2` }] }));
    useWorkoutStore.setState({ activeWorkoutDraft: draft });
    store().startManualTimer(300);
    const manual = store().workoutTimer;
    complete("exercise-1", "exercise-1-1");
    expect(store().workoutTimer).toBe(manual);
    complete("exercise-2", "exercise-2-1");
    expect(store().workoutTimer).toMatchObject({ kind: "rest", endsAtMs: 190000 });
    complete("exercise-1", "exercise-1-2");
    complete("exercise-2", "exercise-2-2");
    expect(store().workoutTimer).toBeNull();
  });

  test("pause, adjust, rehydrate, and resume preserve remaining time", async () => {
    store().startManualTimer(60);
    jest.setSystemTime(110000);
    store().pauseWorkoutTimer();
    expect(store().workoutTimer).toMatchObject({ endsAtMs: null, pausedSeconds: 50 });
    store().adjustWorkoutTimer(15);
    const saved = await mmkvStorage.getItem("workout-store");
    resetWorkoutStore();
    await mmkvStorage.setItem("workout-store", saved!);
    await useWorkoutStore.persist.rehydrate();
    jest.setSystemTime(200000);
    store().resumeWorkoutTimer();
    expect(store().workoutTimer).toMatchObject({ endsAtMs: 265000, pausedSeconds: 0 });
    const running = await mmkvStorage.getItem("workout-store");
    resetWorkoutStore();
    await mmkvStorage.setItem("workout-store", running!);
    await useWorkoutStore.persist.rehydrate();
    expect(store().workoutTimer!.endsAtMs).toBe(265000);
  });

  test("stale notification requests are canceled after adjustment or exit", () => {
    store().startManualTimer(60);
    const first = store().workoutTimer!;
    store().adjustWorkoutTimer(15);
    store().attachTimerNotification(first.id, first.revision, "stale");
    expect(cancelDurationTimerNotification).toHaveBeenCalledWith("stale");
    const current = store().workoutTimer!;
    store().attachTimerNotification(current.id, current.revision, "current");
    store().clearWorkout();
    expect(cancelDurationTimerNotification).toHaveBeenCalledWith("current");
    store().attachTimerNotification(current.id, current.revision, "late");
    expect(cancelDurationTimerNotification).toHaveBeenCalledWith("late");
    expect(store().workoutTimer).toBeNull();
  });

  test("subtracting the remaining time stops; expired timers cannot be extended", () => {
    store().startManualTimer(15);
    store().adjustWorkoutTimer(-15);
    expect(store().workoutTimer).toBeNull();
    store().startManualTimer(15);
    jest.setSystemTime(120000);
    store().adjustWorkoutTimer(15);
    expect(store().workoutTimer).toBeNull();
  });

  test("removing the rest source clears the timer", () => {
    const draft = makeActiveWorkoutDraft();
    draft.exercises[0].restSeconds = 90;
    useWorkoutStore.setState({ activeWorkoutDraft: draft });
    complete("exercise-1", "set-1");
    store().editActiveWorkout("session-1", { kind: "deleteExercise", exerciseId: "exercise-1", confirmed: true });
    expect(store().workoutTimer).toBeNull();
  });
});

describe("ending a workout timer", () => {
  const timerWithNotification = { id: "t1", revision: 0, workoutId: "w1", kind: "rest" as const, label: "Rest",
    endsAtMs: 1000, pausedSeconds: 0, notificationId: "rest-note" };

  it("finishWorkoutTimer clears a timer that ran out but keeps its notification", () => {
    useWorkoutStore.setState({ workoutTimer: timerWithNotification });
    useWorkoutStore.getState().finishWorkoutTimer();
    expect(useWorkoutStore.getState().workoutTimer).toBeNull();
    expect(cancelDurationTimerNotification).not.toHaveBeenCalled();
  });

  it("stopWorkoutTimer cancels the notification of a timer the user stopped", () => {
    useWorkoutStore.setState({ workoutTimer: timerWithNotification });
    useWorkoutStore.getState().stopWorkoutTimer();
    expect(useWorkoutStore.getState().workoutTimer).toBeNull();
    expect(cancelDurationTimerNotification).toHaveBeenCalledWith("rest-note");
  });
});

it("keeps the crew workout tag from start to finish, and adds none to other workouts", async () => {
  const crewWorkout = { crewId: "iron-crew", weekId: "2026-12-14", pickId: "pick-1" };
  const session = { name: "Leg Day", sessionId: "s1", uid: "u1", workoutType: "strength" as const, exercises: makeExercises() };
  const request = () => (createCompleteWorkout as jest.Mock).mock.lastCall[0];

  (createCompleteWorkout as jest.Mock).mockResolvedValue(makeCompleteWorkoutResponse());

  useWorkoutStore.getState().startWorkout({ ...session, crewWorkout });
  useWorkoutStore.getState().updateWorkout({ sessionId: "s1", uid: "u1", exercises: session.exercises });
  await useWorkoutStore.getState().logWorkout(60);
  expect(request().crewWorkout).toEqual(crewWorkout);

  useWorkoutStore.getState().startWorkout(session);
  await useWorkoutStore.getState().logWorkout(60);
  expect(request()).not.toHaveProperty("crewWorkout");
});

it("starts a rep range without planned reps, and completing a set saves the low end shown", () => {
  resetWorkoutStore();
  const [bench] = makeExercises();
  const sets = [{ id: "1", weight: 135, reps: 10 }, { id: "2", weight: 135, reps: 10 }];
  const getExercise = () => useWorkoutStore.getState().activeWorkoutDraft!.exercises[0];

  useWorkoutStore.getState().startWorkout({
    name: "Push", sessionId: "s1", uid: "u1", workoutType: "strength",
    exercises: [{ ...bench, sets, repRange: { min: 8, max: 12 } }],
  });
  expect(getExercise().sets).toEqual([{ id: "1", weight: 135 }, { id: "2", weight: 135 }]);

  useWorkoutStore.getState().completeCurrentSet({ workoutId: "s1", exerciseId: bench.id, setId: "1" });
  expect(getExercise().sets).toEqual([{ id: "1", weight: 135, reps: 8 }, { id: "2", weight: 135 }]);
  expect(useWorkoutStore.getState().workoutProgress?.[bench.id].sets).toEqual([{ id: "1", weight: 135, reps: 8 }]);
});

it("starts repeated, copied and saved runs without the old time", async () => {
  resetWorkoutStore();
  const run = { ...makeExercises()[0], metricType: "distance" as const, sets: [{ id: "1", distanceMiles: 3, durationSec: 1650, paceSignature: [1, 1] }] };
  const plank = { ...makeExercises()[0], metricType: "duration" as const, sets: [{ id: "2", durationSec: 60 }] };
  const workout = makeInitialWorkout({ exercises: [run, plank] });

  useWorkoutStore.getState().setInitialWorkout(workout);
  const copied = useWorkoutStore.getState().initialWorkout!.exercises;
  expect(copied.map((exercise) => exercise.sets)).toEqual([[{ id: "1", distanceMiles: 3 }], [{ id: "2", durationSec: 60 }]]);

  await useWorkoutStore.getState().saveWorkoutAsTemplate(workout);
  const saved = jest.mocked(saveAsTemplate).mock.lastCall![0].exercises;
  expect(saved.map((exercise) => exercise.sets)).toEqual(copied.map((exercise) => exercise.sets));
  expect(run.sets[0].durationSec).toBe(1650);
});

describe("timing a run", () => {
  const START = 1_000_000;
  const outdoorRun = { ...makeExercises()[0], name: "Outdoor Running", metricType: "distance" as const, units: "mi" as const,
    sets: [{ id: "r1" }, { id: "r2" }] };
  const store = () => useWorkoutStore.getState();
  const runId = { exerciseId: outdoorRun.id, setId: "r1" };
  const getSets = () => store().activeWorkoutDraft!.exercises[0].sets;
  const edit = (change: Parameters<ReturnType<typeof store>["editActiveWorkout"]>[1]) => store().editActiveWorkout("s1", change);

  beforeEach(() => {
    jest.useFakeTimers({ now: START });
    resetWorkoutStore();
    store().startWorkout({ name: "Run", sessionId: "s1", uid: "u1", workoutType: "cardio", exercises: [outdoorRun, makeExercises()[1]] });
  });
  afterEach(() => jest.useRealTimers());

  it("leaves pauses out of the time and saves the measured distance", () => {
    store().startRun({ ...runId, usesGps: true });
    jest.advanceTimersByTime(60_000);
    store().pauseRun();
    jest.advanceTimersByTime(300_000);
    store().resumeRun();
    jest.advanceTimersByTime(30_500);
    useWorkoutStore.setState({ activeRun: { ...store().activeRun!, distanceMeters: 482.8 } });
    store().finishRun();
    expect(getSets()[0]).toEqual({ id: "r1", durationSec: 90, distanceMiles: 0.3 });
    expect(store().activeRun).toBeNull();
  });

  it("continues a finished run from its time and distance, but ignores a planned distance", () => {
    useWorkoutStore.setState({ activeWorkoutDraft: { ...store().activeWorkoutDraft!,
      exercises: [{ ...outdoorRun, sets: [{ id: "r1", distanceMiles: 1, durationSec: 600 }, { id: "r2", distanceMiles: 5 }] }] } });
    store().startRun({ ...runId, usesGps: true });
    expect(store().activeRun).toMatchObject({ previousElapsedMs: 600_000, distanceMeters: 1609.344 });
    store().startRun({ ...runId, setId: "r2", usesGps: true });
    expect(store().activeRun).toMatchObject({ setId: "r2", previousElapsedMs: 0, distanceMeters: 0 });
    // Starting another run saved the first one.
    expect(getSets()[0]).toMatchObject({ durationSec: 600, distanceMiles: 1 });
  });

  it("saves how the pace changed, and keeps it when the run is continued", () => {
    store().startRun({ ...runId, usesGps: true });
    const progress = Array.from({ length: 41 }, (_, index) => ({ meters: index * 50, elapsedMs: index * 15_000 }));
    useWorkoutStore.setState({ activeRun: { ...store().activeRun!, distanceMeters: 2000, progress } });
    store().finishRun();
    expect(getSets()[0].paceSignature).toEqual(Array(40).fill(1));

    store().startRun({ ...runId, usesGps: true });
    expect(store().activeRun!.progress).toHaveLength(41);
    // Without GPS, the rest of the run has no pace, so the old signature no longer fits.
    useWorkoutStore.setState({ activeRun: { ...store().activeRun!, usesGps: false, progress: undefined } });
    store().finishRun();
    expect(getSets()[0]).not.toHaveProperty("paceSignature");
  });

  it("can't be completed or deleted until the run is finished", () => {
    store().startRun({ ...runId, usesGps: false });
    expect(store().completeCurrentSet({ workoutId: "s1", ...runId }).completedSet).toBe(false);
    expect(edit({ kind: "deleteExercise", exerciseId: outdoorRun.id, confirmed: true })).toMatch(/Finish your run/);
    expect(store().activeRun).not.toBeNull();
    store().finishRun();
    expect(store().completeCurrentSet({ workoutId: "s1", ...runId }).completedSet).toBe(true);
  });

  it("is dropped when its attempt is replaced or the workout ends", () => {
    store().startRun({ ...runId, usesGps: true });
    store().updateWorkout({ sessionId: "s1", uid: "u1", exercises: [{ ...outdoorRun, sets: [{ id: "new" }] }] });
    expect(store().activeRun).toBeNull();
    store().startRun({ ...runId, setId: "new", usesGps: true });
    store().clearWorkout();
    expect(store().activeRun).toBeNull();
  });

  it("ends a rest and survives closing the app", () => {
    useWorkoutStore.setState({ workoutTimer: { id: "t", revision: 0, workoutId: "s1", kind: "rest", label: "Rest",
      endsAtMs: START + 60_000, pausedSeconds: 0 } });
    store().startRun({ ...runId, usesGps: true });
    expect(store().workoutTimer).toBeNull();
    expect(JSON.parse(mmkvStorage.getItem("workout-store") as string).state.activeRun).toEqual(store().activeRun);
  });
});
