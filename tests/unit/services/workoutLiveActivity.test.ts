import { workoutLiveActivityService } from "@/services/widgets/workout-live-activity-service";
import WorkoutLiveActivity from "@/widgets/WorkoutLiveActivity";
import { Platform } from "react-native";
import { waitFor } from "@testing-library/react-native";
import { createWorkoutLiveActivityState } from "@/services/widgets/createWorkoutLiveActivityState";
import { existsSync } from "fs";
import { join } from "path";

let mockWorkoutState: any;
let mockStoreListeners: ((state: any, previous: any) => void)[] = [];
jest.mock("@/stores/workout-store", () => ({ useWorkoutStore: {
  getState: () => mockWorkoutState,
  subscribe: (listener: (state: any, previous: any) => void) => { mockStoreListeners.push(listener); return () => {}; },
} }));
// Mimics a Zustand update: swap in the new state, then notify subscribers.
const setStoreState = (changes: object) => {
  const previous = mockWorkoutState;
  mockWorkoutState = { ...previous, ...changes };
  mockStoreListeners.forEach((listener) => listener(mockWorkoutState, previous));
};
jest.mock("@/widgets/getWorkoutWidgetLogoUri", () => ({ getWorkoutWidgetLogoUri: async () => "file:///logo.png" }));
jest.mock("@/widgets/WorkoutLiveActivity", () => ({ __esModule: true, default: { start: jest.fn(), getInstances: jest.fn() } }));
// Set when the service registers its listener on import, so it has no initializer.
let mockInteraction: (event: { target: string }) => void;
jest.mock("expo-widgets", () => ({ addUserInteractionListener: jest.fn((listener) => {
  mockInteraction = listener;
  return { remove: jest.fn() };
}) }));
const tap = (...parts: string[]) => mockInteraction({ target: parts.map(encodeURIComponent).join("|") });
let instance: { update: jest.Mock; end: jest.Mock };
let workoutNumber = 0;
const state = (elapsedSeconds = 0): any => ({ workoutId: mockWorkoutState.activeWorkoutDraft.sessionId, workoutName: "Workout", startedAtMs: 1000, timerStartedAtMs: 1000, elapsedSeconds, isPaused: false, isResting: false });
beforeEach(async () => {
  jest.replaceProperty(Platform, "OS", "ios");
  await workoutLiveActivityService.end();
  jest.clearAllMocks();
  mockWorkoutState = { activeWorkoutDraft: { sessionId: `w${++workoutNumber}`, status: "active", exercises: [{ id: "e1", name: "Bench", sets: [{ id: "s1", weight: 225, reps: 10 }] }] }, currentExerciseIndex: 0, workoutProgress: {}, isWorkoutComplete: false };
  instance = { update: jest.fn().mockResolvedValue(undefined), end: jest.fn().mockResolvedValue(undefined) };
  (WorkoutLiveActivity.start as jest.Mock).mockReturnValue(instance);
  (WorkoutLiveActivity.getInstances as jest.Mock).mockReturnValue([]);
});
// Import-time initialization has no workout, just a listener.
mockWorkoutState = { activeWorkoutDraft: null };
(WorkoutLiveActivity.getInstances as jest.Mock).mockReturnValue([]);

test("tapping the Dynamic Island opens a screen that exists", async () => {
  await workoutLiveActivityService.sync(state());
  const url = (WorkoutLiveActivity.start as jest.Mock).mock.calls[0][1];
  expect(url).toBe("builtmode://activeWorkout");
  const screen = url.replace("builtmode://", "");
  expect(existsSync(join(process.cwd(), "app/(protected)", `${screen}.tsx`))).toBe(true);
});

test("sends no timer when none is active", async () => {
  await workoutLiveActivityService.sync(state());
  expect(WorkoutLiveActivity.start).toHaveBeenCalledWith(expect.objectContaining({
    timerId: null, timerKind: null, timerEndsAtMs: null, timerPausedSeconds: 0, timerTotalSeconds: null,
    setTimerEndsAtMs: null, setTimerPausedSeconds: null,
  }), expect.any(String));
});

test("rest view buttons adjust or skip only the timer they were drawn for", async () => {
  const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
  const workoutId = mockWorkoutState.activeWorkoutDraft.sessionId;
  mockWorkoutState.workoutTimer = { id: "t1", revision: 0, workoutId, kind: "rest", label: "Bench",
    endsAtMs: 90000, pausedSeconds: 0, totalSeconds: 90 };
  mockWorkoutState.adjustWorkoutTimer = jest.fn();
  mockWorkoutState.stopWorkoutTimer = jest.fn();
  await workoutLiveActivityService.sync(state());
  expect(WorkoutLiveActivity.start).toHaveBeenCalledWith(expect.objectContaining({
    timerId: "t1", timerKind: "rest", timerTotalSeconds: 90,
  }), expect.any(String));

  tap("builtmode.adjust-timer", workoutId, "t1", "15");
  tap("builtmode.adjust-timer", workoutId, "t1", "-15");
  expect(mockWorkoutState.adjustWorkoutTimer.mock.calls).toEqual([[15], [-15]]);
  tap("builtmode.skip-timer", workoutId, "t1");
  expect(mockWorkoutState.stopWorkoutTimer).toHaveBeenCalledTimes(1);

  tap("builtmode.adjust-timer", workoutId, "an-older-timer", "15");
  tap("builtmode.skip-timer", "another-workout", "t1");
  tap("builtmode.adjust-timer", workoutId, "t1", "600");
  expect(mockWorkoutState.adjustWorkoutTimer).toHaveBeenCalledTimes(2);
  expect(mockWorkoutState.stopWorkoutTimer).toHaveBeenCalledTimes(1);
  warn.mockRestore();
});

test("starting, pausing, and finishing a timer each update the Live Activity once", async () => {
  await workoutLiveActivityService.sync(state());
  const rest = { id: "t1", revision: 0, workoutId: "w", kind: "rest", label: "Bench", endsAtMs: 90000, pausedSeconds: 0 };
  setStoreState({ workoutTimer: rest });
  await waitFor(() => expect(instance.update).toHaveBeenCalledTimes(1));
  expect(instance.update).toHaveBeenLastCalledWith(expect.objectContaining({ timerKind: "rest", timerEndsAtMs: 90000 }));
  setStoreState({ workoutTimer: { ...rest, revision: 1, endsAtMs: null, pausedSeconds: 42 } });
  await waitFor(() => expect(instance.update).toHaveBeenCalledTimes(2));
  expect(instance.update).toHaveBeenLastCalledWith(expect.objectContaining({ timerEndsAtMs: null, timerPausedSeconds: 42 }));
  setStoreState({ workoutTimer: null });
  await waitFor(() => expect(instance.update).toHaveBeenCalledTimes(3));
  expect(instance.update).toHaveBeenLastCalledWith(expect.objectContaining({ timerKind: null }));
});

test("a set timer updates the Live Activity when it starts, pauses, and finishes", async () => {
  await workoutLiveActivityService.sync(state());
  const setTimer = { exerciseId: "e1", setId: "s1", status: "running", startedAtMs: 1000, expiresAtMs: 90000,
    durationSeconds: 89, pausedRemainingSeconds: null };
  setStoreState({ durationSetTimer: setTimer });
  await waitFor(() => expect(instance.update).toHaveBeenCalledTimes(1));
  expect(instance.update).toHaveBeenLastCalledWith(
    expect.objectContaining({ setTimerEndsAtMs: 90000, setTimerPausedSeconds: null }));
  setStoreState({ durationSetTimer: { ...setTimer, status: "paused", expiresAtMs: null, pausedRemainingSeconds: 42 } });
  await waitFor(() => expect(instance.update).toHaveBeenCalledTimes(2));
  expect(instance.update).toHaveBeenLastCalledWith(
    expect.objectContaining({ setTimerEndsAtMs: null, setTimerPausedSeconds: 42 }));
  setStoreState({ durationSetTimer: null });
  await waitFor(() => expect(instance.update).toHaveBeenCalledTimes(3));
  expect(instance.update).toHaveBeenLastCalledWith(
    expect.objectContaining({ setTimerEndsAtMs: null, setTimerPausedSeconds: null }));
});

test("ignores a timer that belongs to another set", async () => {
  mockWorkoutState.durationSetTimer = { exerciseId: "e1", setId: "an-older-set", status: "running", startedAtMs: 1000,
    expiresAtMs: 90000, durationSeconds: 89, pausedRemainingSeconds: null };
  await workoutLiveActivityService.sync(state());
  expect(WorkoutLiveActivity.start).toHaveBeenCalledWith(
    expect.objectContaining({ setTimerEndsAtMs: null }), expect.any(String));
});

test("unrelated store changes do not resync", async () => {
  await workoutLiveActivityService.sync(state());
  setStoreState({ currentExerciseIndex: 0 });
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(instance.update).not.toHaveBeenCalled();
});

test("starts once and skips identical updates", async () => {
  await workoutLiveActivityService.sync(state());
  await workoutLiveActivityService.sync(state());
  expect(WorkoutLiveActivity.start).toHaveBeenCalledTimes(1);
  expect(instance.update).not.toHaveBeenCalled();
});

test("snapshot and native action target agree on the first unfinished set ID", async () => {
  mockWorkoutState.activeWorkoutDraft.exercises[0].sets = [{ id: "s1", weight: 100 }, { id: "s2", weight: 200 }];
  mockWorkoutState.workoutProgress = { e1: { sets: [{ id: "s2" }], completed: false } };
  const snapshot = createWorkoutLiveActivityState({
    workout: mockWorkoutState.activeWorkoutDraft, workoutProgress: mockWorkoutState.workoutProgress,
    currentExerciseIndex: 0, elapsedSeconds: 10, nowMs: 11000, isPaused: false,
  });
  expect(snapshot).toMatchObject({ setNumber: 1, weight: 100 });
  await workoutLiveActivityService.sync(snapshot);
  expect(WorkoutLiveActivity.start).toHaveBeenCalledWith(expect.objectContaining({
    currentExerciseId: "e1", currentSetId: "s1", setNumber: 1, weight: 100, canCompleteCurrentSet: true,
  }), expect.any(String));
});

test("superset transitions update the Lock Screen to the selected partner and round", async () => {
  mockWorkoutState.activeWorkoutDraft.exercises = ["a", "b"].map((id) => ({
    id, name: id, supersetId: "pair", sets: [{ id: `${id}1` }, { id: `${id}2` }],
  }));
  await workoutLiveActivityService.sync(state());
  mockWorkoutState.workoutProgress = { a: { sets: [{ id: "a1" }], completed: false } };
  mockWorkoutState.currentExerciseIndex = 1;
  await workoutLiveActivityService.sync(state(1));
  expect(instance.update).toHaveBeenLastCalledWith(expect.objectContaining({ currentExerciseId: "b", currentSetId: "b1" }));
  mockWorkoutState.workoutProgress.b = { sets: [{ id: "b1" }], completed: false };
  mockWorkoutState.currentExerciseIndex = 0;
  await workoutLiveActivityService.sync(state(2));
  expect(instance.update).toHaveBeenLastCalledWith(expect.objectContaining({ currentExerciseId: "a", currentSetId: "a2", setNumber: 2 }));
});

test("completed exercises have no actionable set in either Lock Screen projection", async () => {
  mockWorkoutState.workoutProgress = { e1: { sets: [{ id: "s1" }], completed: true } };
  const snapshot = createWorkoutLiveActivityState({
    workout: mockWorkoutState.activeWorkoutDraft, workoutProgress: mockWorkoutState.workoutProgress,
    currentExerciseIndex: 0, elapsedSeconds: 0, nowMs: 1000, isPaused: false,
  });
  expect(snapshot.weight).toBeUndefined();
  await workoutLiveActivityService.sync(snapshot);
  expect(WorkoutLiveActivity.start).toHaveBeenCalledWith(expect.objectContaining({ currentSetId: null, canCompleteCurrentSet: false }), expect.any(String));
});
test("missing native activity clears the stale reference and recovers once", async () => {
  await workoutLiveActivityService.sync(state());
  instance.update.mockRejectedValueOnce(new Error("LiveActivityNotFoundException: Can't find live activity with id: old"));
  const replacement = { update: jest.fn().mockResolvedValue(undefined), end: jest.fn().mockResolvedValue(undefined) };
  (WorkoutLiveActivity.start as jest.Mock).mockReturnValue(replacement);
  await expect(workoutLiveActivityService.sync(state(1))).resolves.toBeUndefined();
  expect(WorkoutLiveActivity.start).toHaveBeenCalledTimes(2);
  await workoutLiveActivityService.sync(state(2));
  expect(replacement.update).toHaveBeenCalledTimes(1);
});
test("a second missing activity suppresses repeated errors and restarts for this workout", async () => {
  await workoutLiveActivityService.sync(state());
  instance.update.mockRejectedValue(new Error("LiveActivityNotFoundException"));
  await workoutLiveActivityService.sync(state(1));
  await workoutLiveActivityService.sync(state(2));
  await workoutLiveActivityService.sync(state(3));
  expect(WorkoutLiveActivity.start).toHaveBeenCalledTimes(2);
  expect(instance.update).toHaveBeenCalledTimes(2);
});
test("unexpected native errors propagate instead of triggering recreation", async () => {
  await workoutLiveActivityService.sync(state());
  instance.update.mockRejectedValueOnce(new Error("Permission denied"));
  await expect(workoutLiveActivityService.sync(state(1))).rejects.toThrow("Permission denied");
  expect(WorkoutLiveActivity.start).toHaveBeenCalledTimes(1);
});
test("finishing or stale workouts do not start activities", async () => {
  const stale = state();
  mockWorkoutState.activeWorkoutDraft.status = "finishing";
  await workoutLiveActivityService.sync(stale);
  mockWorkoutState.activeWorkoutDraft.sessionId = "another";
  mockWorkoutState.activeWorkoutDraft.status = "active";
  await workoutLiveActivityService.sync(stale);
  expect(WorkoutLiveActivity.start).not.toHaveBeenCalled();
});
test("end invalidates queued syncs and prevents subsequent updates from restarting the activity", async () => {
  await workoutLiveActivityService.sync(state());
  const pending = workoutLiveActivityService.sync(state(1));
  const ending = workoutLiveActivityService.end();
  await Promise.all([pending, ending]);
  await workoutLiveActivityService.sync(state(2));
  expect(instance.update).not.toHaveBeenCalled();
  expect(instance.end).toHaveBeenCalledTimes(1);
  expect(WorkoutLiveActivity.start).toHaveBeenCalledTimes(1);
});
test("a missing update finishing after end was requested cannot recreate the activity", async () => {
  await workoutLiveActivityService.sync(state());
  let reject!: (error: Error) => void;
  instance.update.mockReturnValueOnce(new Promise((_resolve, rejectUpdate) => { reject = rejectUpdate; }));
  const pending = workoutLiveActivityService.sync(state(1));
  await waitFor(() => expect(instance.update).toHaveBeenCalled());
  const ending = workoutLiveActivityService.end();
  reject(new Error("LiveActivityNotFoundException"));
  await Promise.all([pending, ending]);
  expect(WorkoutLiveActivity.start).toHaveBeenCalledTimes(1);
});
test("ending an already missing native activity still clears cached state", async () => {
  await workoutLiveActivityService.sync(state());
  instance.end.mockRejectedValueOnce(new Error("LiveActivityNotFoundException"));
  await expect(workoutLiveActivityService.end()).resolves.toBeUndefined();
  await workoutLiveActivityService.sync(state(1));
  expect(WorkoutLiveActivity.start).toHaveBeenCalledTimes(1);
});
test("Android performs no native live activity operations", async () => {
  jest.replaceProperty(Platform, "OS", "android");
  await workoutLiveActivityService.sync(state());
  await workoutLiveActivityService.end();
  expect(WorkoutLiveActivity.start).not.toHaveBeenCalled();
});

test("marks a completion-only activity so the view hides set counts", async () => {
  mockWorkoutState.activeWorkoutDraft.exercises = [{ id: "e1", name: "Yoga", metricType: "completion", sets: [{ id: "s1" }] }];
  await workoutLiveActivityService.sync(state());
  expect(WorkoutLiveActivity.start).toHaveBeenCalledWith(expect.objectContaining({
    exerciseName: "Yoga", isCompletionOnly: true, canCompleteCurrentSet: true,
  }), expect.any(String));
});

test("a run with a time still shows its distance", async () => {
  Object.assign(mockWorkoutState.activeWorkoutDraft.exercises[0], {
    metricType: "distance", units: "mi", sets: [{ id: "s1", distanceMiles: 3, durationSec: 1650 }],
  });
  await workoutLiveActivityService.sync(state());
  expect(WorkoutLiveActivity.start).toHaveBeenCalledWith(
    expect.objectContaining({ distance: 3, durationSeconds: undefined }), expect.any(String));
});

test("a run sends its clock, distance and pace, and its buttons pause and resume only that run", async () => {
  const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
  const workoutId = mockWorkoutState.activeWorkoutDraft.sessionId;
  mockWorkoutState.activeWorkoutDraft.exercises = [
    { id: "e1", name: "Outdoor Running", metricType: "distance", units: "mi", sets: [{ id: "s1" }] },
  ];
  Object.assign(mockWorkoutState, { pauseRun: jest.fn(), resumeRun: jest.fn() });
  await workoutLiveActivityService.sync(state());
  const noRun = { runStartedAtMs: null, runPausedSeconds: null, runDistance: null, runPace: null };
  expect(WorkoutLiveActivity.start).toHaveBeenCalledWith(expect.objectContaining(noRun), expect.any(String));

  const startedAtMs = Date.now();
  const run = { exerciseId: "e1", setId: "s1", usesGps: true, startedAtMs, previousElapsedMs: 60_000, distanceMeters: 804.672, lastPoint: null };
  setStoreState({ activeRun: run });
  await waitFor(() => expect(instance.update).toHaveBeenCalledTimes(1));
  expect(instance.update).toHaveBeenLastCalledWith(expect.objectContaining({
    runStartedAtMs: startedAtMs - 60_000, runPausedSeconds: null, runDistance: "0.50 mi", runPace: expect.stringMatching(/^2:0\d \/mi$/),
  }));
  tap("builtmode.pause-run", workoutId, "s1");
  expect(mockWorkoutState.pauseRun).toHaveBeenCalledTimes(1);

  setStoreState({ activeRun: { ...run, startedAtMs: null } });
  await waitFor(() => expect(instance.update).toHaveBeenCalledTimes(2));
  expect(instance.update).toHaveBeenLastCalledWith(expect.objectContaining({ runStartedAtMs: null, runPausedSeconds: 60 }));
  tap("builtmode.resume-run", workoutId, "s1");
  tap("builtmode.resume-run", workoutId, "an-older-set");
  tap("builtmode.resume-run", "another-workout", "s1");
  expect(mockWorkoutState.resumeRun).toHaveBeenCalledTimes(1);
  warn.mockRestore();
});

test("a run can't be completed from the Lock Screen or watch until it has a time", async () => {
  const sets = (set: object) => [{ id: "e1", name: "Outdoor Running", metricType: "distance", units: "mi", sets: [{ id: "s1", ...set }] }];
  mockWorkoutState.activeWorkoutDraft.exercises = sets({ distanceMiles: 3 });
  await workoutLiveActivityService.sync(state());
  expect(WorkoutLiveActivity.start).toHaveBeenCalledWith(
    expect.objectContaining({ needsRunStart: true, canCompleteCurrentSet: false, distance: 3 }), expect.any(String));

  mockWorkoutState.activeWorkoutDraft.exercises = sets({ distanceMiles: 3, durationSec: 1650 });
  await workoutLiveActivityService.sync(state());
  expect(instance.update).toHaveBeenLastCalledWith(
    expect.objectContaining({ needsRunStart: false, canCompleteCurrentSet: true }));
});
