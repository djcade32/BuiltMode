import { mmkvStorage } from "@/stores/mmkv-storage-wrapper";
import { useWorkoutStore } from "@/stores/workout-store";
import { useUserStore } from "@/stores/user-store";
import { useNotificationPreferencesStore } from "@/stores/notification-preferences-store";
import { makeActiveWorkoutDraft, makeExercise } from "../../test-utils/workout-fixtures";
import { resetWorkoutStore } from "../../test-utils/reset-workout-store";
import { completeSetFromNotification, controlTimerFromNotification } from "@/services/workout-notification-task";
import { reconcileWorkoutNotification, workoutLiveActivityService } from "@/services/widgets/workout-live-activity-service.android";
import { ringsTimerBellNatively } from "@/services/widgets/native-timer-bell";
import { auth } from "@/lib/firebase";

const mockShow = jest.fn().mockResolvedValue(true);
const mockDismiss = jest.fn().mockResolvedValue(undefined);
jest.mock("@/modules/builtmode-workout-notification", () => ({
  getWorkoutNotificationModule: () => ({ show: mockShow, dismiss: mockDismiss }),
}));
jest.mock("@/lib/firebase", () => ({ auth: { currentUser: { uid: "user-1" }, authStateReady: jest.fn().mockResolvedValue(undefined) } }));
jest.mock("expo-application", () => ({ nativeApplicationVersion: "1.0.0" }));
jest.mock("@/services/apple-health-service", () => ({ queueCompletedWorkoutForAppleHealth: jest.fn() }));
jest.mock("@/services/template-service", () => ({ saveAsTemplate: jest.fn() }));
jest.mock("@/services/workout-service", () => ({ createCompleteWorkout: jest.fn() }));
jest.mock("@/services/notification-service", () => ({
  cancelDurationTimerNotification: jest.fn().mockResolvedValue(undefined),
}));
let session = 0;
function action(exerciseId = "a", setId = "a1") {
  return { uid: "user-1", workoutId: useWorkoutStore.getState().activeWorkoutDraft!.sessionId, exerciseId, setId };
}
beforeEach(async () => {
  resetWorkoutStore();
  await workoutLiveActivityService.end();
  jest.clearAllMocks();
  (auth as any).currentUser = { uid: "user-1" };
  (auth.authStateReady as jest.Mock).mockResolvedValue(undefined);
  mockShow.mockResolvedValue(true);
  useUserStore.setState({ user: { uid: "user-1" } as any });
  useNotificationPreferencesStore.setState({ enabledByUid: {} });
  useWorkoutStore.setState({ activeWorkoutDraft: {
    ...makeActiveWorkoutDraft(), sessionId: `workout-${++session}`,
    exercises: ["a", "b"].map((id) => makeExercise({ id, supersetId: "pair",
      sets: [{ id: `${id}1`, reps: 8 }, { id: `${id}2`, reps: 8 }] })),
  } });
});

test("shows persisted workout and deduplicates identical updates", async () => {
  await reconcileWorkoutNotification();
  await reconcileWorkoutNotification();
  expect(mockShow).toHaveBeenCalledTimes(1);
  expect(mockShow).toHaveBeenCalledWith(expect.objectContaining({ exerciseId: "a", setId: "a1", isPaused: false, actionLabel: "Complete Set" }));
});

test("completes sets through the real store, alternates supersets, and rejects duplicate taps", async () => {
  await Promise.all([completeSetFromNotification(action()), completeSetFromNotification(action())]);
  expect(useWorkoutStore.getState().workoutProgress?.a.sets).toHaveLength(1);
  expect(mockShow).toHaveBeenLastCalledWith(expect.objectContaining({ exerciseId: "b", setId: "b1", actionLabel: "Complete Set" }));
  await completeSetFromNotification(action("b", "b1"));
  expect(mockShow).toHaveBeenLastCalledWith(expect.objectContaining({ exerciseId: "a", setId: "a2", actionLabel: "Finish Exercise" }));
  await completeSetFromNotification(action());
  expect(useWorkoutStore.getState().workoutProgress?.a.sets).toHaveLength(1);
  await completeSetFromNotification(action("a", "a2"));
  expect(mockShow).toHaveBeenLastCalledWith(expect.objectContaining({ exerciseId: "b", setId: "b2", actionLabel: "Finish Exercise" }));
  await completeSetFromNotification(action("b", "b2"));
  expect(useWorkoutStore.getState().isWorkoutComplete).toBe(true);
  expect(mockShow).toHaveBeenLastCalledWith(expect.objectContaining({ exerciseId: null, setId: null, text: expect.stringContaining("review and save") }));
});

test("rejects malformed, previous-workout, and different-account actions", async () => {
  await completeSetFromNotification({ uid: "user-1" });
  await completeSetFromNotification({ ...action(), workoutId: "old" });
  await completeSetFromNotification({ ...action(), uid: "other" });
  expect(useWorkoutStore.getState().workoutProgress).toBeNull();
});

test("checks restored auth after waiting, not stale persisted user identity", async () => {
  (auth.authStateReady as jest.Mock).mockImplementationOnce(async () => { (auth as any).currentUser = null; });
  await completeSetFromNotification(action());
  expect(useWorkoutStore.getState().workoutProgress).toBeNull();
  expect(mockDismiss).toHaveBeenCalled();
});

test("notification opt-out removes the card and prevents actions", async () => {
  useNotificationPreferencesStore.getState().setEnabled("user-1", false);
  await completeSetFromNotification(action());
  expect(mockShow).not.toHaveBeenCalled();
  expect(mockDismiss).toHaveBeenCalled();
  expect(useWorkoutStore.getState().workoutProgress).toBeNull();
});

test("permission denial does not cache a successful display", async () => {
  mockShow.mockResolvedValueOnce(false);
  await reconcileWorkoutNotification();
  await reconcileWorkoutNotification();
  expect(mockShow).toHaveBeenCalledTimes(2);
});

test("ending invalidates pending sync and prevents resurrection of the ended workout", async () => {
  const pending = reconcileWorkoutNotification();
  await workoutLiveActivityService.end();
  await pending;
  await reconcileWorkoutNotification();
  expect(mockShow).not.toHaveBeenCalled();
  expect(mockDismiss).toHaveBeenCalled();
});

function startRest() {
  const workout = useWorkoutStore.getState().activeWorkoutDraft!;
  useWorkoutStore.setState({ activeWorkoutDraft: { ...workout, exercises: [makeExercise({ id: "a", restSeconds: 60,
    sets: [{ id: "a1", reps: 8 }, { id: "a2", reps: 8 }] })] } });
  return completeSetFromNotification(action());
}
function timerTap(timerAction: string, extra: object = {}) {
  const timer = useWorkoutStore.getState().workoutTimer!;
  return controlTimerFromNotification({ action: timerAction, uid: "user-1", workoutId: timer.workoutId, timerId: timer.id, ...extra });
}

test("a headless set completion shows the rest view, whose native countdown rings the bell", async () => {
  await startRest();
  const timer = useWorkoutStore.getState().workoutTimer!;
  expect(mockShow).toHaveBeenLastCalledWith(expect.objectContaining({
    setId: "a2",
    timer: { timerId: timer.id, endsAtMs: timer.endsAtMs, pausedSeconds: 0, totalSeconds: 60,
      title: "Rest · Bench Press", text: "Next: Set 2 of 2 · 8 reps" },
  }));
  expect(ringsTimerBellNatively(timer.id)).toBe(true);
});

test("the app rings the bell itself when the card could not be shown", async () => {
  mockShow.mockResolvedValue(false);
  await startRest();
  expect(ringsTimerBellNatively(useWorkoutStore.getState().workoutTimer!.id)).toBe(false);
});

test("timer changes refresh the card, and a stopped timer returns to the exercise view", async () => {
  await startRest();
  const timerId = useWorkoutStore.getState().workoutTimer!.id;
  useWorkoutStore.getState().pauseWorkoutTimer();
  await reconcileWorkoutNotification();
  expect(mockShow).toHaveBeenLastCalledWith(expect.objectContaining({ timer: expect.objectContaining({ endsAtMs: null, pausedSeconds: 60 }) }));
  // A paused timer cannot end, so nothing rings it.
  expect(ringsTimerBellNatively(timerId)).toBe(false);
  useWorkoutStore.getState().stopWorkoutTimer();
  await reconcileWorkoutNotification();
  expect(mockShow).toHaveBeenLastCalledWith(expect.objectContaining({ setId: "a2", timer: null }));
});

test("rest view taps adjust and skip only the timer they were drawn for", async () => {
  await startRest();
  const endsAtMs = useWorkoutStore.getState().workoutTimer!.endsAtMs!;
  await timerTap("adjust-timer", { seconds: "15" });
  expect(useWorkoutStore.getState().workoutTimer!.endsAtMs).toBe(endsAtMs + 15000);
  expect(mockShow).toHaveBeenLastCalledWith(expect.objectContaining({ timer: expect.objectContaining({ endsAtMs: endsAtMs + 15000 }) }));
  await timerTap("adjust-timer", { seconds: "-15" });
  expect(useWorkoutStore.getState().workoutTimer!.endsAtMs).toBe(endsAtMs);

  await timerTap("adjust-timer", { seconds: "600" });
  await timerTap("adjust-timer", { seconds: "15", timerId: "an-older-timer" });
  await timerTap("skip-timer", { uid: "someone-else" });
  expect(useWorkoutStore.getState().workoutTimer!.endsAtMs).toBe(endsAtMs);

  await timerTap("skip-timer");
  expect(useWorkoutStore.getState().workoutTimer).toBeNull();
  expect(mockShow).toHaveBeenLastCalledWith(expect.objectContaining({ timer: null }));
});

test("recovers after a failed native update", async () => {
  mockShow.mockRejectedValueOnce(new Error("native failure"));
  await expect(reconcileWorkoutNotification()).rejects.toThrow("native failure");
  await reconcileWorkoutNotification();
  expect(mockShow).toHaveBeenCalledTimes(2);
});

test("finishing, discarded and signed-out workouts clear a previously shown card", async () => {
  await reconcileWorkoutNotification();
  const workout = useWorkoutStore.getState().activeWorkoutDraft!;
  useWorkoutStore.setState({ activeWorkoutDraft: { ...workout, status: "finishing" } });
  await reconcileWorkoutNotification();
  expect(mockDismiss).toHaveBeenCalledTimes(1);
  useWorkoutStore.setState({ activeWorkoutDraft: null });
  await reconcileWorkoutNotification();
  expect(mockDismiss).toHaveBeenCalledTimes(2);
  useWorkoutStore.setState({ activeWorkoutDraft: workout });
  (auth as any).currentUser = null;
  await reconcileWorkoutNotification();
  expect(mockDismiss).toHaveBeenCalledTimes(3);
});

test("resumes the next set from rehydrated persisted progress", async () => {
  await completeSetFromNotification(action());
  const saved = await mmkvStorage.getItem("workout-store");
  resetWorkoutStore();
  await mmkvStorage.setItem("workout-store", saved!);
  await useWorkoutStore.persist.rehydrate();
  await completeSetFromNotification(action("b", "b1"));
  expect(useWorkoutStore.getState().workoutProgress?.a.sets).toHaveLength(1);
  expect(useWorkoutStore.getState().workoutProgress?.b.sets).toHaveLength(1);
  expect(mockShow).toHaveBeenLastCalledWith(expect.objectContaining({ setId: "a2" }));
});

test("a completion-only activity shows no set count and finishes in one tap", async () => {
  const draft = useWorkoutStore.getState().activeWorkoutDraft!;
  useWorkoutStore.setState({ activeWorkoutDraft: { ...draft,
    exercises: [makeExercise({ id: "a", name: "Yoga", metricType: "completion", sets: [{ id: "a1" }] })] } });
  await reconcileWorkoutNotification();
  expect(mockShow).toHaveBeenLastCalledWith(expect.objectContaining({ text: "Yoga", actionLabel: "Finish Activity" }));
  await completeSetFromNotification(action());
  expect(useWorkoutStore.getState().isWorkoutComplete).toBe(true);
});

test("a run shows its own clock, distance and pace without a complete button", async () => {
  const workout = useWorkoutStore.getState().activeWorkoutDraft!;
  const startedAtMs = Date.now();
  useWorkoutStore.setState({
    activeWorkoutDraft: { ...workout, exercises: [makeExercise({ id: "run", name: "Outdoor Running", metricType: "distance", units: "mi", sets: [{ id: "r1" }] })] },
    activeRun: { exerciseId: "run", setId: "r1", usesGps: true, startedAtMs, previousElapsedMs: 480_000, distanceMeters: 1609.344, lastPoint: null },
  });
  await reconcileWorkoutNotification();
  expect(mockShow).toHaveBeenLastCalledWith(expect.objectContaining({
    text: "Outdoor Running · 1.00 mi · 8:00 /mi", timerStartedAtMs: startedAtMs - 480_000, isPaused: false, exerciseId: null, setId: null, timer: null,
  }));

  useWorkoutStore.getState().pauseRun();
  await reconcileWorkoutNotification();
  expect(mockShow).toHaveBeenLastCalledWith(expect.objectContaining({
    text: "Outdoor Running · 1.00 mi · 8:00 /mi · Paused at 08:00", isPaused: true,
  }));

  useWorkoutStore.getState().finishRun();
  await reconcileWorkoutNotification();
  expect(mockShow).toHaveBeenLastCalledWith(expect.objectContaining({ setId: "r1", actionLabel: "Finish Exercise" }));
});

test("a run that hasn't started says where to start it, without a complete button", async () => {
  const workout = useWorkoutStore.getState().activeWorkoutDraft!;
  const run = makeExercise({ id: "run", name: "Outdoor Running", metricType: "distance", units: "mi", sets: [{ id: "r1" }] });
  useWorkoutStore.setState({ activeWorkoutDraft: { ...workout, exercises: [run] } });
  await reconcileWorkoutNotification();
  expect(mockShow).toHaveBeenLastCalledWith(expect.objectContaining({
    text: "Outdoor Running · Open BuiltMode to start your run", exerciseId: null, setId: null,
  }));

  useWorkoutStore.setState({ activeWorkoutDraft: { ...workout, exercises: [{ ...run, sets: [{ id: "r1", durationSec: 1650 }] }] } });
  await reconcileWorkoutNotification();
  expect(mockShow).toHaveBeenLastCalledWith(expect.objectContaining({ exerciseId: "run", setId: "r1", actionLabel: "Finish Exercise" }));
});
