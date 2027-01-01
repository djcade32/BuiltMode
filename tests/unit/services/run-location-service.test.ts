import { hasAskedForLocation, startRun } from "@/services/run-location-service";
import { useWorkoutStore } from "@/stores/workout-store";
import { waitFor } from "@testing-library/react-native";
import * as Location from "expo-location";
import { AppState } from "react-native";
import { resetWorkoutStore } from "../../test-utils/reset-workout-store";
import { makeActiveWorkoutDraft, makeExercise } from "../../test-utils/workout-fixtures";

// Set when the service registers on import, so they have no initializer.
let mockTask: (body: any) => Promise<void>;
let mockIsTracking = false;
jest.mock("expo-task-manager", () => ({ defineTask: (_name: string, task: any) => { mockTask = task; } }));
jest.mock("expo-location", () => ({
  Accuracy: { Highest: 5 },
  ActivityType: { Fitness: 3 },
  getForegroundPermissionsAsync: jest.fn(),
  requestForegroundPermissionsAsync: jest.fn(),
  hasServicesEnabledAsync: jest.fn(),
  hasStartedLocationUpdatesAsync: jest.fn(async () => mockIsTracking),
  startLocationUpdatesAsync: jest.fn(async () => { mockIsTracking = true; }),
  stopLocationUpdatesAsync: jest.fn(async () => { mockIsTracking = false; }),
}));
jest.mock("expo-application", () => ({ nativeApplicationVersion: "1.0.0" }));
jest.mock("@/services/apple-health-service", () => ({ queueCompletedWorkoutForAppleHealth: jest.fn() }));
jest.mock("@/services/template-service", () => ({ saveAsTemplate: jest.fn() }));
jest.mock("@/services/workout-service", () => ({ createCompleteWorkout: jest.fn() }));
jest.mock("@/services/notification-service", () => ({ cancelDurationTimerNotification: jest.fn() }));

const start = jest.mocked(Location.startLocationUpdatesAsync);
const stop = jest.mocked(Location.stopLocationUpdatesAsync);
const askPermission = Location.requestForegroundPermissionsAsync as jest.Mock;
const outdoor = makeExercise({ id: "run", name: "Outdoor Running", metricType: "distance", units: "mi", sets: [{ id: "1" }] });
const treadmill = { ...outdoor, exerciseId: "running-treadmill" };
const getRun = () => useWorkoutStore.getState().activeRun;
// Captured here because clearing the mocks below forgets calls made on import.
const onAppStateChange = jest.mocked(AppState.addEventListener).mock.calls[0]?.[1];

beforeEach(async () => {
  resetWorkoutStore();
  await waitFor(() => expect(mockIsTracking).toBe(false));
  jest.clearAllMocks();
  askPermission.mockResolvedValue({ granted: true });
  (Location.hasServicesEnabledAsync as jest.Mock).mockResolvedValue(true);
  useWorkoutStore.setState({ activeWorkoutDraft: { ...makeActiveWorkoutDraft(), exercises: [outdoor] } });
});

test("GPS runs from start to finish, including through a pause", async () => {
  await startRun(outdoor, "1");
  await waitFor(() => expect(start).toHaveBeenCalledTimes(1));
  expect(start.mock.calls[0][1]).toMatchObject({ pausesUpdatesAutomatically: false, foregroundService: expect.any(Object) });

  useWorkoutStore.getState().pauseRun();
  useWorkoutStore.getState().resumeRun();
  expect(stop).not.toHaveBeenCalled();
  useWorkoutStore.getState().finishRun();
  await waitFor(() => expect(stop).toHaveBeenCalledTimes(1));
});

test("leaving the workout turns GPS off", async () => {
  await startRun(outdoor, "1");
  await waitFor(() => expect(mockIsTracking).toBe(true));
  useWorkoutStore.getState().clearWorkout();
  await waitFor(() => expect(mockIsTracking).toBe(false));
});

test.each([
  ["denied", { granted: false }, true],
  ["approximate on iPhone", { granted: true, ios: { accuracy: "reduced" } }, true],
  ["approximate on Android", { granted: true, android: { accuracy: "coarse" } }, true],
  ["turned off for the phone", { granted: true }, false],
])("still times the run when location is %s", async (_case, permission, isEnabled) => {
  askPermission.mockResolvedValue(permission);
  (Location.hasServicesEnabledAsync as jest.Mock).mockResolvedValue(isEnabled);
  await startRun(outdoor, "1");
  expect(getRun()).toMatchObject({ setId: "1", usesGps: false });
  expect(start).not.toHaveBeenCalled();
});

test.each([
  ["undetermined", false],
  ["granted", true],
  ["denied", true],
])("knows whether the phone has asked when location is %s", async (status, hasAsked) => {
  (Location.getForegroundPermissionsAsync as jest.Mock).mockResolvedValue({ status });
  expect(await hasAskedForLocation()).toBe(hasAsked);
  expect(askPermission).not.toHaveBeenCalled();
});

test("a treadmill run never asks for location", async () => {
  useWorkoutStore.setState({ activeWorkoutDraft: { ...makeActiveWorkoutDraft(), exercises: [treadmill] } });
  await startRun(treadmill, "1");
  expect(askPermission).not.toHaveBeenCalled();
  expect(getRun()).toMatchObject({ usesGps: false });
});

test("background points add to the run's distance", async () => {
  await startRun(outdoor, "1");
  const startedAt = getRun()!.startedAtMs!;
  const location = (latitude: number, seconds: number) =>
    ({ coords: { latitude, longitude: -75, accuracy: 5 }, timestamp: startedAt + seconds * 1000 });
  await mockTask({ data: { locations: [location(40, 1), location(40.0009, 31)] }, error: null });
  expect(getRun()!.distanceMeters).toBeCloseTo(100, 0);

  const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
  await mockTask({ data: undefined, error: { message: "denied" } });
  expect(getRun()!.distanceMeters).toBeCloseTo(100, 0);
  warn.mockRestore();
});

test("opening the app starts GPS again after it couldn't start", async () => {
  const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
  start.mockRejectedValueOnce(new Error("The app is in the background"));
  await startRun(outdoor, "1");
  await waitFor(() => expect(warn).toHaveBeenCalled());
  onAppStateChange!("active");
  await waitFor(() => expect(mockIsTracking).toBe(true));
  warn.mockRestore();
});
