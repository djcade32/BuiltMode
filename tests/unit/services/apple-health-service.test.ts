import { getAuth } from "firebase/auth";
import { useAppleHealthPreferencesStore } from "@/stores/apple-health-preferences-store";
import { appleHealthExportKey, useAppleHealthExportStore } from "@/stores/apple-health-export-store";
import { getWorkoutCalories, isSameWorkout, processAppleHealthExports, removeLateDuplicateWorkouts, queueCompletedWorkoutForAppleHealth, retryAppleHealthExport, mapAppleHealthActivityType } from "@/services/apple-health-service";
import { getAppleHealthWorkoutAuthorizationStatus, requestAppleHealthWorkoutAuthorization } from "@/services/apple-health-service";
import { requireOptionalNativeModule } from "expo";
import { Platform } from "react-native";

jest.mock("expo", () => ({ requireOptionalNativeModule: jest.fn() }));

const nativeModule = {
  saveWorkout: jest.fn(),
  getActiveCalories: jest.fn(),
  getOtherAppWorkouts: jest.fn(),
  deleteWorkout: jest.fn(),
  isAvailable: jest.fn(),
  getWorkoutAuthorizationStatus: jest.fn(),
  requestWorkoutAuthorization: jest.fn(),
};

beforeEach(() => {
  jest.resetAllMocks();
  useAppleHealthExportStore.setState({ jobs: {} });
  useAppleHealthPreferencesStore.setState({ enabledByUid: { alice: true } });
  jest.mocked(getAuth).mockReturnValue({ currentUser: { uid: "alice" } } as any);
  jest.replaceProperty(Platform, "OS", "ios");
  jest.mocked(requireOptionalNativeModule).mockReturnValue(nativeModule);
  nativeModule.isAvailable.mockReturnValue(true);
  nativeModule.getOtherAppWorkouts.mockResolvedValue([]);
  nativeModule.deleteWorkout.mockResolvedValue(undefined);
});
afterEach(() => jest.restoreAllMocks());

test("iOS uses the HealthKit module", async () => {
  nativeModule.getWorkoutAuthorizationStatus.mockResolvedValue("authorized");
  await getAppleHealthWorkoutAuthorizationStatus();
  expect(requireOptionalNativeModule).toHaveBeenCalledWith("BuiltModeHealthKit");
});

test("Android uses the Health Connect module", async () => {
  jest.replaceProperty(Platform, "OS", "android");
  nativeModule.getWorkoutAuthorizationStatus.mockResolvedValue("authorized");
  expect(await getAppleHealthWorkoutAuthorizationStatus()).toBe("authorized");
  expect(requireOptionalNativeModule).toHaveBeenCalledWith("BuiltModeHealthConnect");
});

test("Android queues and saves completed workouts to Health Connect", async () => {
  jest.replaceProperty(Platform, "OS", "android");
  nativeModule.getWorkoutAuthorizationStatus.mockResolvedValue("authorized");
  queue();
  await processAppleHealthExports("alice");
  expect(nativeModule.saveWorkout).toHaveBeenCalledWith(expect.objectContaining({ syncIdentifier: "builtmode:session-1" }));
  expect(useAppleHealthExportStore.getState().jobs[jobKey].status).toBe("saved");
});

test("Android names Health Connect in blocked messages", async () => {
  jest.replaceProperty(Platform, "OS", "android");
  nativeModule.getWorkoutAuthorizationStatus.mockResolvedValue("notDetermined");
  queue();
  await processAppleHealthExports("alice");
  expect(useAppleHealthExportStore.getState().jobs[jobKey].message).toBe("Allow workout access in Health Connect to export this workout.");
});

test.each(["web"] as const)("%s never loads a health module or requests access", async (platform) => {
  jest.replaceProperty(Platform, "OS", platform);
  expect(await getAppleHealthWorkoutAuthorizationStatus()).toBe("unavailable");
  expect(await requestAppleHealthWorkoutAuthorization()).toBe("unavailable");
  expect(requireOptionalNativeModule).not.toHaveBeenCalled();
});

test("a build missing the native module is safe", async () => {
  jest.mocked(requireOptionalNativeModule).mockReturnValue(null);
  expect(await getAppleHealthWorkoutAuthorizationStatus()).toBe("unavailable");
  expect(await requestAppleHealthWorkoutAuthorization()).toBe("unavailable");
});

test("an unavailable device never requests authorization", async () => {
  nativeModule.isAvailable.mockReturnValue(false);
  expect(await getAppleHealthWorkoutAuthorizationStatus()).toBe("unavailable");
  expect(await requestAppleHealthWorkoutAuthorization()).toBe("unavailable");
  expect(nativeModule.requestWorkoutAuthorization).not.toHaveBeenCalled();
});

test.each(["notDetermined", "authorized", "denied"])("status checks report %s without prompting", async (status) => {
  nativeModule.getWorkoutAuthorizationStatus.mockResolvedValue(status);
  expect(await getAppleHealthWorkoutAuthorizationStatus()).toBe(status);
  expect(nativeModule.requestWorkoutAuthorization).not.toHaveBeenCalled();
});

test.each(["authorized", "denied", "notDetermined"])("explicit permission requests return the actual %s status", async (status) => {
  nativeModule.requestWorkoutAuthorization.mockResolvedValue(status);
  expect(await requestAppleHealthWorkoutAuthorization()).toBe(status);
  expect(nativeModule.requestWorkoutAuthorization).toHaveBeenCalledTimes(1);
});

test("concurrent callers share one permission request", async () => {
  let finish!: (status: string) => void;
  nativeModule.requestWorkoutAuthorization.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
  const first = requestAppleHealthWorkoutAuthorization();
  const second = requestAppleHealthWorkoutAuthorization();
  expect(nativeModule.requestWorkoutAuthorization).toHaveBeenCalledTimes(1);
  finish("authorized");
  expect(await Promise.all([first, second])).toEqual(["authorized", "authorized"]);
});

test("native errors propagate and do not prevent retrying", async () => {
  nativeModule.requestWorkoutAuthorization.mockRejectedValueOnce(new Error("HealthKit failed"));
  await expect(requestAppleHealthWorkoutAuthorization()).rejects.toThrow("HealthKit failed");
  nativeModule.requestWorkoutAuthorization.mockResolvedValue("authorized");
  expect(await requestAppleHealthWorkoutAuthorization()).toBe("authorized");
  expect(nativeModule.requestWorkoutAuthorization).toHaveBeenCalledTimes(2);
});

const draft = { uid: "alice", sessionId: "session-1", name: "Private name", notes: "Private notes", workoutType: "strength" as const, exercises: [], startedAtMs: 1000, lastEditedAtMs: 1000, status: "active" as const };
const jobKey = appleHealthExportKey("alice", "session-1");
function queue() { queueCompletedWorkoutForAppleHealth(draft, 60, 121000); }

test.each([
  ["strength", "traditionalStrengthTraining"], ["cardio", "mixedCardio"],
  ["conditioning", "crossTraining"], ["mixed", "crossTraining"], ["skill", "other"], ["recovery", "other"],
])("maps %s conservatively to %s", (type, expected) => expect(mapAppleHealthActivityType(type)).toBe(expected));

test("exports a summary with active duration, without private workout details", async () => {
  nativeModule.getWorkoutAuthorizationStatus.mockResolvedValue("authorized");
  queue();
  await processAppleHealthExports("alice");
  expect(nativeModule.saveWorkout).toHaveBeenCalledWith({ syncIdentifier: "builtmode:session-1", activityType: "traditionalStrengthTraining", startedAtMs: 1000, completedAtMs: 121000, durationSeconds: 60 });
  expect(useAppleHealthExportStore.getState().jobs[jobKey].status).toBe("saved");
  expect(nativeModule.requestWorkoutAuthorization).not.toHaveBeenCalled();
});

test("opt-out and unsupported platforms do not queue workouts", () => {
  useAppleHealthPreferencesStore.getState().setEnabled("alice", false);
  queue();
  expect(useAppleHealthExportStore.getState().jobs).toEqual({});
  useAppleHealthPreferencesStore.getState().setEnabled("alice", true);
  jest.replaceProperty(Platform, "OS", "web");
  queue();
  expect(useAppleHealthExportStore.getState().jobs).toEqual({});
});

test("duplicate completion and simultaneous processing only write once", async () => {
  nativeModule.getWorkoutAuthorizationStatus.mockResolvedValue("authorized");
  queue(); queue();
  await Promise.all([processAppleHealthExports("alice"), processAppleHealthExports("alice")]);
  queue();
  retryAppleHealthExport("alice", "session-1");
  await processAppleHealthExports("alice");
  expect(nativeModule.saveWorkout).toHaveBeenCalledTimes(1);
});

test("a failed native save retries the exact same sync identifier and dates", async () => {
  nativeModule.getWorkoutAuthorizationStatus.mockResolvedValue("authorized");
  nativeModule.saveWorkout.mockRejectedValueOnce(new Error("Device locked"));
  queue();
  await processAppleHealthExports("alice");
  expect(useAppleHealthExportStore.getState().jobs[jobKey].status).toBe("failed");
  retryAppleHealthExport("alice", "session-1");
  await processAppleHealthExports("alice");
  expect(nativeModule.saveWorkout.mock.calls[0]).toEqual(nativeModule.saveWorkout.mock.calls[1]);
  expect(useAppleHealthExportStore.getState().jobs[jobKey].status).toBe("saved");
});

test.each(["denied", "unavailable", "notDetermined"])("%s access blocks export without prompting", async (permission) => {
  nativeModule.getWorkoutAuthorizationStatus.mockResolvedValue(permission);
  queue();
  await processAppleHealthExports("alice");
  expect(nativeModule.saveWorkout).not.toHaveBeenCalled();
  expect(nativeModule.requestWorkoutAuthorization).not.toHaveBeenCalled();
  expect(useAppleHealthExportStore.getState().jobs[jobKey].status).toBe("blocked");
});

test.each(["account", "preference"])("rechecks %s after awaiting native permission", async (change) => {
  queue();
  nativeModule.getWorkoutAuthorizationStatus.mockImplementationOnce(async () => {
    if (change === "account") jest.mocked(getAuth).mockReturnValue({ currentUser: { uid: "bob" } } as any);
    else useAppleHealthPreferencesStore.getState().setEnabled("alice", false);
    return "authorized";
  });
  await processAppleHealthExports("alice");
  expect(nativeModule.saveWorkout).not.toHaveBeenCalled();
});

test("invalid timing fails safely rather than inventing a duration", async () => {
  nativeModule.getWorkoutAuthorizationStatus.mockResolvedValue("authorized");
  queueCompletedWorkoutForAppleHealth(draft, 1000, 2000);
  await processAppleHealthExports("alice");
  expect(nativeModule.saveWorkout).not.toHaveBeenCalled();
  expect(useAppleHealthExportStore.getState().jobs[jobKey].status).toBe("failed");
});

const readCalories = (uid = "alice", sessionId = "session-1") => getWorkoutCalories({ params: { uid, sessionId } });

test.each(["ios", "android"] as const)("%s reads rounded calories for the exact workout window", async (platform) => {
  jest.replaceProperty(Platform, "OS", platform);
  nativeModule.getActiveCalories.mockResolvedValue({ calories: 319.6, source: "com.apple.health.watch", sourceName: "Apple Watch" });
  queue();
  const { startedAtMs, completedAtMs } = useAppleHealthExportStore.getState().jobs[jobKey].workout;
  expect(await readCalories()).toEqual({ calories: 320, sourceName: "Apple Watch" });
  expect(nativeModule.getActiveCalories).toHaveBeenCalledWith(startedAtMs, completedAtMs, null);
});

test.each([null, 0, 0.2])("a reading of %s shows no calories", async (reading) => {
  nativeModule.getActiveCalories.mockResolvedValue(reading === null ? null : { calories: reading, source: "watch", sourceName: null });
  queue();
  expect(await readCalories()).toBeNull();
});

test("a failed calorie read shows no calories", async () => {
  jest.spyOn(console, "warn").mockImplementation(() => {});
  nativeModule.getActiveCalories.mockRejectedValue(new Error("Locked"));
  queue();
  expect(await readCalories()).toBeNull();
});

test("calories are not read for other accounts, unknown workouts, or a disconnected account", async () => {
  queue();
  expect(await readCalories("bob")).toBeNull();
  expect(await readCalories("alice", "another-session")).toBeNull();
  useAppleHealthPreferencesStore.getState().setEnabled("alice", false);
  expect(await readCalories()).toBeNull();
  expect(nativeModule.getActiveCalories).not.toHaveBeenCalled();
});

test("older builds without the calorie function show no calories", async () => {
  const { getActiveCalories, ...olderModule } = nativeModule;
  jest.mocked(requireOptionalNativeModule).mockReturnValue(olderModule);
  queue();
  expect(await readCalories()).toBeNull();
});

const MINUTE = 60_000;
const minutes = (start: number, end: number) => ({ startedAtMs: start * MINUTE, completedAtMs: end * MINUTE });

test.each([
  ["a watch stopped two minutes late", minutes(0, 62), true],
  ["a watch covering exactly half", minutes(30, 60), true],
  ["a 15 minute warm-up run", minutes(0, 15), false],
  ["a watch left running for three hours", minutes(0, 180), false],
  ["a workout right after", minutes(60, 120), false],
])("a 60 minute workout compared with %s", (_name, other, expected) => {
  expect(isSameWorkout(minutes(0, 60), other)).toBe(expected);
});

describe("workouts another app already logged", () => {
  const watchWorkout = { startedAtMs: 2000, completedAtMs: 125000 };
  const job = () => useAppleHealthExportStore.getState().jobs[jobKey];
  const saveThenSyncWatch = async () => {
    queue();
    await processAppleHealthExports("alice");
    expect(job().status).toBe("saved");
    nativeModule.getOtherAppWorkouts.mockResolvedValue([watchWorkout]);
  };
  beforeEach(() => {
    nativeModule.getWorkoutAuthorizationStatus.mockResolvedValue("authorized");
    jest.spyOn(Date, "now").mockReturnValue(130000);
    jest.spyOn(console, "warn").mockImplementation(() => {});
  });

  test("are not saved again, and retrying does not save them", async () => {
    nativeModule.getOtherAppWorkouts.mockResolvedValue([watchWorkout]);
    queue();
    await processAppleHealthExports("alice");
    retryAppleHealthExport("alice", "session-1");
    await processAppleHealthExports("alice");
    expect(nativeModule.getOtherAppWorkouts).toHaveBeenCalledWith(1000, 121000);
    expect(nativeModule.saveWorkout).not.toHaveBeenCalled();
    expect(job()).toMatchObject({ status: "skipped", message: "Already in Apple Health from your watch or another app." });
  });

  test("a failed check or an older build still saves", async () => {
    nativeModule.getOtherAppWorkouts.mockRejectedValue(new Error("Locked"));
    queue();
    await processAppleHealthExports("alice");
    expect(job().status).toBe("saved");

    useAppleHealthExportStore.setState({ jobs: {} });
    const { getOtherAppWorkouts, ...olderModule } = nativeModule;
    jest.mocked(requireOptionalNativeModule).mockReturnValue(olderModule);
    queue();
    await processAppleHealthExports("alice");
    expect(job().status).toBe("saved");
  });

  test("that sync later replace BuiltMode's copy once", async () => {
    await saveThenSyncWatch();
    await removeLateDuplicateWorkouts("alice");
    await removeLateDuplicateWorkouts("alice");
    expect(nativeModule.deleteWorkout).toHaveBeenCalledTimes(1);
    expect(nativeModule.deleteWorkout).toHaveBeenCalledWith("builtmode:session-1");
    expect(job().status).toBe("skipped");
  });

  test("a failed removal is tried again next time", async () => {
    await saveThenSyncWatch();
    nativeModule.deleteWorkout.mockRejectedValueOnce(new Error("Locked"));
    await removeLateDuplicateWorkouts("alice");
    expect(job().status).toBe("saved");
    await removeLateDuplicateWorkouts("alice");
    expect(job().status).toBe("skipped");
  });

  test.each([
    ["after 48 hours", () => jest.spyOn(Date, "now").mockReturnValue(121000 + 48 * 60 * MINUTE)],
    ["after an account change", () => jest.mocked(getAuth).mockReturnValue({ currentUser: { uid: "bob" } } as any)],
    ["when the connection is off", () => useAppleHealthPreferencesStore.getState().setEnabled("alice", false)],
  ])("nothing is removed %s", async (_name, setUp) => {
    await saveThenSyncWatch();
    setUp();
    await removeLateDuplicateWorkouts("alice");
    expect(nativeModule.deleteWorkout).not.toHaveBeenCalled();
    expect(job().status).toBe("saved");
  });
});

describe("calorie sources", () => {
  const reading = (source: string, sourceName: string | null = null) => ({ calories: 250, source, sourceName });

  test("the app that logged the matching workout is preferred", async () => {
    nativeModule.getOtherAppWorkouts.mockResolvedValue([
      { startedAtMs: 0, completedAtMs: 10 * 60_000, source: "com.strava" },
      { startedAtMs: 2000, completedAtMs: 125000, source: "com.garmin.connect" },
    ]);
    nativeModule.getActiveCalories.mockResolvedValue(reading("com.garmin.connect", "Garmin Connect"));
    queue();
    expect(await readCalories()).toEqual({ calories: 250, sourceName: "Garmin Connect" });
    expect(nativeModule.getActiveCalories).toHaveBeenCalledWith(1000, 121000, "com.garmin.connect");
  });

  test("a workout this phone has no record of uses its saved times", async () => {
    nativeModule.getActiveCalories.mockResolvedValue(reading("watch"));
    const savedTimes = { startedAtMs: 5000, completedAtMs: 65000 };
    expect(await getWorkoutCalories({ params: { uid: "alice", sessionId: "reinstalled", savedTimes } })).toEqual({ calories: 250, sourceName: null });
    expect(nativeModule.getActiveCalories).toHaveBeenCalledWith(5000, 65000, null);
  });

  test("exact times from this phone win over saved times", async () => {
    nativeModule.getActiveCalories.mockResolvedValue(reading("watch"));
    queue();
    await getWorkoutCalories({ params: { uid: "alice", sessionId: "session-1", savedTimes: { startedAtMs: 5000, completedAtMs: 65000 } } });
    expect(nativeModule.getActiveCalories).toHaveBeenCalledWith(1000, 121000, null);
  });
});
