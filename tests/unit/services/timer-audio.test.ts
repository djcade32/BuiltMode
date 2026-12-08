import { createAudioPlayer, setAudioModeAsync } from "expo-audio";
import { AppState, Platform } from "react-native";
import { configureTimerAudio, getLatestTimerDeadline, playTimerBell, watchTimerAudio } from "@/services/timer-audio";
import { useWorkoutStore } from "@/stores/workout-store";
import { makeActiveWorkoutDraft } from "../../test-utils/workout-fixtures";
import { resetWorkoutStore } from "../../test-utils/reset-workout-store";

const mockPlayer = { loop: false, play: jest.fn(), pause: jest.fn(), seekTo: jest.fn().mockResolvedValue(undefined) };
jest.mock("expo-audio", () => ({
  createAudioPlayer: jest.fn(() => mockPlayer),
  setAudioModeAsync: jest.fn().mockResolvedValue(undefined),
}));

const runningDurationSet = (expiresAtMs: number) => ({
  exerciseId: "e1", setId: "s1", status: "running" as const, startedAtMs: 0,
  expiresAtMs, durationSeconds: 30, pausedRemainingSeconds: null,
});

beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(100000);
  jest.clearAllMocks();
  resetWorkoutStore();
  useWorkoutStore.setState({ activeWorkoutDraft: makeActiveWorkoutDraft() });
});
afterEach(() => { jest.useRealTimers(); jest.restoreAllMocks(); });

it("lets timer audio play on Silent Mode and in the background without stopping music", async () => {
  await configureTimerAudio();
  expect(setAudioModeAsync).toHaveBeenCalledWith({
    playsInSilentMode: true, shouldPlayInBackground: true, interruptionMode: "mixWithOthers",
  });
});

it("plays the bell from the start", async () => {
  playTimerBell();
  await Promise.resolve();
  expect(mockPlayer.seekTo).toHaveBeenCalledWith(0);
  expect(mockPlayer.play).toHaveBeenCalled();
});

it("finds the latest future deadline among running timers", () => {
  expect(getLatestTimerDeadline({ workoutTimer: null, durationSetTimer: null }, 100000)).toBeNull();
  expect(getLatestTimerDeadline({ workoutTimer: null, durationSetTimer: runningDurationSet(150000) }, 100000)).toBe(150000);
  expect(getLatestTimerDeadline({
    workoutTimer: { id: "t", revision: 0, workoutId: "w", kind: "rest", label: "Rest", endsAtMs: 160000, pausedSeconds: 0 },
    durationSetTimer: runningDurationSet(150000),
  }, 100000)).toBe(160000);
  // Paused and already-finished timers do not keep the app awake.
  expect(getLatestTimerDeadline({ workoutTimer: null, durationSetTimer: { ...runningDurationSet(150000), status: "paused" } }, 100000)).toBeNull();
  expect(getLatestTimerDeadline({ workoutTimer: null, durationSetTimer: runningDurationSet(90000) }, 100000)).toBeNull();
});

it("loops silent audio only while a timer counts down", () => {
  const unwatch = watchTimerAudio();
  expect(mockPlayer.play).not.toHaveBeenCalled();

  useWorkoutStore.getState().startManualTimer(60);
  expect(createAudioPlayer).toHaveBeenCalled();
  expect(mockPlayer.loop).toBe(true);
  expect(mockPlayer.play).toHaveBeenCalledTimes(1);

  useWorkoutStore.getState().pauseWorkoutTimer();
  expect(mockPlayer.pause).toHaveBeenCalledTimes(1);
  unwatch();
});

it("stops the loop after the deadline even if no screen clears the timer", () => {
  const unwatch = watchTimerAudio();
  useWorkoutStore.getState().startManualTimer(10);
  expect(mockPlayer.play).toHaveBeenCalledTimes(1);
  jest.advanceTimersByTime(10000 + 3000);
  expect(mockPlayer.pause).toHaveBeenCalledTimes(1);
  unwatch();
});

describe("on Android", () => {
  const originalAppState = AppState.currentState;
  beforeEach(() => jest.replaceProperty(Platform, "OS", "android"));
  afterEach(() => { AppState.currentState = originalAppState; });

  it("rings in the foreground only, leaving the background to the alarm notification", async () => {
    AppState.currentState = "background";
    playTimerBell();
    await Promise.resolve();
    expect(mockPlayer.play).not.toHaveBeenCalled();

    AppState.currentState = "active";
    playTimerBell();
    await Promise.resolve();
    expect(mockPlayer.play).toHaveBeenCalledTimes(1);
  });

  it("never starts the silent loop", () => {
    const unwatch = watchTimerAudio();
    useWorkoutStore.getState().startManualTimer(60);
    expect(mockPlayer.play).not.toHaveBeenCalled();
    unwatch();
  });
});
