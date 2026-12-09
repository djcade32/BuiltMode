import { mmkvStorage } from "@/stores/mmkv-storage-wrapper";
import { useWorkoutStore } from "@/stores/workout-store";
import { useUserStore } from "@/stores/user-store";
import { useNotificationPreferencesStore } from "@/stores/notification-preferences-store";
import { makeActiveWorkoutDraft, makeExercise } from "../../test-utils/workout-fixtures";
import { resetWorkoutStore } from "../../test-utils/reset-workout-store";
import { completeSetFromNotification } from "@/services/workout-notification-task";
import { reconcileWorkoutNotification, workoutLiveActivityService } from "@/services/widgets/workout-live-activity-service.android";
import { auth } from "@/lib/firebase";
import { scheduleWorkoutTimerNotification } from "@/services/notification-service";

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
  ensureTimerNotificationChannel: jest.fn().mockResolvedValue(undefined),
  scheduleWorkoutTimerNotification: jest.fn().mockResolvedValue("alarm-1"),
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

test("schedules configured rest after a headless set completion", async () => {
  const workout = useWorkoutStore.getState().activeWorkoutDraft!;
  useWorkoutStore.setState({ activeWorkoutDraft: { ...workout, exercises: [makeExercise({ id: "a", restSeconds: 60,
    sets: [{ id: "a1", reps: 8 }, { id: "a2", reps: 8 }] })] } });
  await completeSetFromNotification(action());
  expect(scheduleWorkoutTimerNotification).toHaveBeenCalledWith(expect.objectContaining({ kind: "rest" }));
  expect(useWorkoutStore.getState().workoutTimer?.notificationId).toBe("alarm-1");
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
