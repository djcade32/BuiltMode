import { getAppleHealthWorkoutAuthorizationStatus, requestAppleHealthWorkoutAuthorization } from "@/services/apple-health-service";
import { requireOptionalNativeModule } from "expo";
import { Platform } from "react-native";

jest.mock("expo", () => ({ requireOptionalNativeModule: jest.fn() }));

const nativeModule = {
  isAvailable: jest.fn(),
  getWorkoutAuthorizationStatus: jest.fn(),
  requestWorkoutAuthorization: jest.fn(),
};

beforeEach(() => {
  jest.resetAllMocks();
  jest.replaceProperty(Platform, "OS", "ios");
  jest.mocked(requireOptionalNativeModule).mockReturnValue(nativeModule);
  nativeModule.isAvailable.mockReturnValue(true);
});
afterEach(() => jest.restoreAllMocks());

test.each(["android", "web"] as const)("%s never loads HealthKit or requests access", async (platform) => {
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
