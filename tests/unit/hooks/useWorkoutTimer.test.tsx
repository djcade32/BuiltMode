import { act, renderHook } from "@testing-library/react-native";
import { AppState, type AppStateStatus } from "react-native";
import Toast from "react-native-toast-message";
import { useWorkoutTimer } from "@/hooks/useWorkoutTimer";
import { useWorkoutStore } from "@/stores/workout-store";
import { cancelDurationTimerNotification, scheduleWorkoutTimerNotification } from "@/services/notification-service";
import { playTimerBell } from "@/services/timer-audio";
import { ringsTimerBellNatively } from "@/services/widgets/native-timer-bell";
import { makeActiveWorkoutDraft } from "../../test-utils/workout-fixtures";
import { resetWorkoutStore } from "../../test-utils/reset-workout-store";

jest.mock("@/services/timer-audio", () => ({ playTimerBell: jest.fn() }));
jest.mock("@/services/widgets/native-timer-bell", () => ({ ringsTimerBellNatively: jest.fn(() => false) }));
jest.mock("expo-haptics", () => ({ notificationAsync: jest.fn().mockResolvedValue(undefined), NotificationFeedbackType: { Success: "success" } }));
jest.mock("react-native-toast-message", () => ({ show: jest.fn() }));
jest.mock("@/services/notification-service", () => ({
  scheduleWorkoutTimerNotification: jest.fn().mockResolvedValue(null),
  cancelDurationTimerNotification: jest.fn().mockResolvedValue(undefined),
}));
const originalAppState = AppState.currentState;
let resume: (state: AppStateStatus) => void;
const store = () => useWorkoutStore.getState();
beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(100000);
  jest.clearAllMocks();
  resetWorkoutStore();
  useWorkoutStore.setState({ activeWorkoutDraft: makeActiveWorkoutDraft() });
  AppState.currentState = "active";
  jest.spyOn(AppState, "addEventListener").mockImplementation((_event, callback) => {
    resume = callback;
    return { remove: jest.fn() };
  });
  jest.mocked(scheduleWorkoutTimerNotification).mockResolvedValue(null);
});
afterEach(() => { jest.useRealTimers(); jest.restoreAllMocks(); AppState.currentState = originalAppState; });

it("expires once in the foreground with feedback", async () => {
  store().startManualTimer(1);
  const view = renderHook(useWorkoutTimer);
  await act(async () => { jest.advanceTimersByTime(1000); });
  expect(store().workoutTimer).toBeNull();
  expect(playTimerBell).toHaveBeenCalledTimes(1);
  expect(Toast.show).toHaveBeenCalledWith(expect.objectContaining({ text1: "Timer complete", props: { icon: "timer" } }));
  await act(async () => { jest.advanceTimersByTime(2000); });
  expect(playTimerBell).toHaveBeenCalledTimes(1);
  view.unmount();
});

it("leaves the bell to the Android workout card when it is counting the timer down", async () => {
  jest.mocked(ringsTimerBellNatively).mockReturnValueOnce(true);
  store().startManualTimer(1);
  const view = renderHook(useWorkoutTimer);
  await act(async () => { jest.advanceTimersByTime(1000); });
  expect(store().workoutTimer).toBeNull();
  expect(playTimerBell).not.toHaveBeenCalled();
  view.unmount();
});

it("keeps the notification of a timer that ran out, since it may still need to ring", async () => {
  jest.mocked(scheduleWorkoutTimerNotification).mockResolvedValueOnce("scheduled");
  store().startManualTimer(1);
  renderHook(useWorkoutTimer);
  await act(async () => {});
  expect(store().workoutTimer!.notificationId).toBe("scheduled");
  await act(async () => { jest.advanceTimersByTime(1000); });
  expect(store().workoutTimer).toBeNull();
  expect(cancelDurationTimerNotification).not.toHaveBeenCalled();
});

it("rest toasts show the timer icon when rest starts and ends", async () => {
  renderHook(useWorkoutTimer);
  act(() => useWorkoutStore.setState({ workoutTimer: { id: "rest-1", revision: 0, workoutId: store().activeWorkoutDraft!.sessionId,
    kind: "rest", label: "Rest", endsAtMs: Date.now() + 1000, pausedSeconds: 0 } }));
  expect(Toast.show).toHaveBeenCalledWith(expect.objectContaining({ text1: "Rest started", props: { icon: "timer" } }));
  await act(async () => { jest.advanceTimersByTime(1000); });
  expect(Toast.show).toHaveBeenCalledWith(expect.objectContaining({ text1: "Rest complete", props: { icon: "timer" } }));
});

it("recovers remaining time after backgrounding without replaying an expired alert", async () => {
  store().startManualTimer(60);
  const view = renderHook(useWorkoutTimer);
  await act(async () => {});
  act(() => { AppState.currentState = "background"; jest.setSystemTime(120000); });
  act(() => { AppState.currentState = "active"; resume("active"); });
  expect(view.result.current.remainingSeconds).toBe(40);
  act(() => { AppState.currentState = "background"; jest.setSystemTime(170000); });
  act(() => { AppState.currentState = "active"; resume("active"); });
  expect(store().workoutTimer).toBeNull();
  expect(playTimerBell).not.toHaveBeenCalled();
});

it("rings on time while the app is in the background, without a toast", async () => {
  store().startManualTimer(1);
  renderHook(useWorkoutTimer);
  act(() => { AppState.currentState = "background"; });
  await act(async () => { jest.advanceTimersByTime(1000); });
  expect(store().workoutTimer).toBeNull();
  expect(playTimerBell).toHaveBeenCalledTimes(1);
  expect(Toast.show).not.toHaveBeenCalledWith(expect.objectContaining({ text1: "Timer complete" }));
});

it("cancels a notification that finishes scheduling after the timer stopped", async () => {
  let resolve!: (value: string) => void;
  jest.mocked(scheduleWorkoutTimerNotification).mockReturnValueOnce(new Promise((done) => { resolve = done; }));
  store().startManualTimer(60);
  renderHook(useWorkoutTimer);
  act(() => store().stopWorkoutTimer());
  await act(async () => resolve("late-notification"));
  expect(cancelDurationTimerNotification).toHaveBeenCalledWith("late-notification");
  expect(store().workoutTimer).toBeNull();
});

it("cancels old schedules on pause and reschedules with a fresh deadline on resume", async () => {
  jest.mocked(scheduleWorkoutTimerNotification).mockResolvedValueOnce("first").mockResolvedValueOnce("second");
  store().startManualTimer(60);
  renderHook(useWorkoutTimer);
  await act(async () => {});
  act(() => { jest.setSystemTime(110000); store().pauseWorkoutTimer(); });
  expect(cancelDurationTimerNotification).toHaveBeenCalledWith("first");
  expect(scheduleWorkoutTimerNotification).toHaveBeenCalledTimes(1);
  await act(async () => { jest.setSystemTime(200000); store().resumeWorkoutTimer(); });
  expect(scheduleWorkoutTimerNotification).toHaveBeenLastCalledWith(expect.objectContaining({ endsAtMs: 250000 }));
  expect(store().workoutTimer!.notificationId).toBe("second");
});

it("notification failure does not stop a running timer", async () => {
  jest.mocked(scheduleWorkoutTimerNotification).mockRejectedValueOnce(new Error("unavailable"));
  store().startManualTimer(60);
  const view = renderHook(useWorkoutTimer);
  await act(async () => {});
  expect(view.result.current.remainingSeconds).toBe(60);
  expect(store().workoutTimer).not.toBeNull();
});

it("drops a restored countdown from a different workout", () => {
  store().startManualTimer(60);
  useWorkoutStore.setState({ activeWorkoutDraft: { ...makeActiveWorkoutDraft(), sessionId: "new" } });
  renderHook(useWorkoutTimer);
  expect(store().workoutTimer).toBeNull();
  expect(scheduleWorkoutTimerNotification).not.toHaveBeenCalled();
});
