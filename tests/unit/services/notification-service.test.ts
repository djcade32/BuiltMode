import { registerPushToken, requestNotificationPermission, subscribeToPushTokenRefresh } from "@/services/notification-service";
import * as Notifications from "expo-notifications";
import { getAuth } from "firebase/auth";
import { httpsCallable } from "firebase/functions";
import { getToken, onTokenRefresh } from "@react-native-firebase/messaging";
import { Platform } from "react-native";

jest.mock("@/lib/firebase", () => ({ functions: {} }));
jest.mock("@react-native-firebase/app", () => ({ getApp: jest.fn(() => ({})) }));
jest.mock("@react-native-firebase/messaging", () => ({
  getMessaging: jest.fn(() => ({})),
  getToken: jest.fn(),
  isDeviceRegisteredForRemoteMessages: jest.fn(() => true),
  registerDeviceForRemoteMessages: jest.fn(),
  onTokenRefresh: jest.fn(),
}));
jest.mock("expo-notifications", () => ({
  getPermissionsAsync: jest.fn(),
  requestPermissionsAsync: jest.fn(),
  setNotificationChannelAsync: jest.fn(),
  IosAuthorizationStatus: { PROVISIONAL: 3 },
  AndroidImportance: { DEFAULT: 3 },
}));
jest.mock("react-native-toast-message", () => ({ show: jest.fn() }));

const allowed = { granted: true, canAskAgain: true };
const undecided = { granted: false, canAskAgain: true };
const denied = { granted: false, canAskAgain: false };
const mockRegister = jest.fn();

beforeEach(() => {
  jest.clearAllMocks();
  jest.replaceProperty(Platform, "OS", "ios");
  (getAuth as jest.Mock).mockReturnValue({ currentUser: { uid: "alice" } });
  (httpsCallable as jest.Mock).mockReturnValue(mockRegister);
  (getToken as jest.Mock).mockResolvedValue("device-token");
  (Notifications.getPermissionsAsync as jest.Mock).mockResolvedValue(undecided);
  (Notifications.requestPermissionsAsync as jest.Mock).mockResolvedValue(allowed);
});
afterEach(() => jest.restoreAllMocks());

test.each([undecided, denied])("automatic registration never prompts or registers without permission: %o", async (permission) => {
  (Notifications.getPermissionsAsync as jest.Mock).mockResolvedValue(permission);
  await registerPushToken();
  expect(Notifications.requestPermissionsAsync).not.toHaveBeenCalled();
  expect(getToken).not.toHaveBeenCalled();
  expect(mockRegister).not.toHaveBeenCalled();
});

test("token refresh also checks permission without prompting", async () => {
  subscribeToPushTokenRefresh();
  await (onTokenRefresh as jest.Mock).mock.calls[0][1]();
  expect(Notifications.getPermissionsAsync).toHaveBeenCalled();
  expect(Notifications.requestPermissionsAsync).not.toHaveBeenCalled();
  expect(mockRegister).not.toHaveBeenCalled();
});

test.each([allowed, { granted: false, canAskAgain: true, ios: { status: 3 } }])("existing permission registers without a prompt: %o", async (permission) => {
  (Notifications.getPermissionsAsync as jest.Mock).mockResolvedValue(permission);
  expect(await requestNotificationPermission()).toBe("enabled");
  expect(Notifications.requestPermissionsAsync).not.toHaveBeenCalled();
  expect(mockRegister).toHaveBeenCalledWith({ token: "device-token", platform: "ios" });
});

test("explicit opt-in requests permission and registers the device when granted", async () => {
  (Notifications.getPermissionsAsync as jest.Mock).mockResolvedValueOnce(undecided).mockResolvedValue(allowed);
  expect(await requestNotificationPermission()).toBe("enabled");
  expect(Notifications.requestPermissionsAsync).toHaveBeenCalledWith({ ios: { allowAlert: true, allowBadge: true, allowSound: true } });
  expect(mockRegister).toHaveBeenCalledTimes(1);
});

test("denying the native prompt does not register a token", async () => {
  (Notifications.requestPermissionsAsync as jest.Mock).mockResolvedValue(denied);
  expect(await requestNotificationPermission()).toBe("denied");
  expect(mockRegister).not.toHaveBeenCalled();
});

test("previously denied permission requires Settings without another prompt", async () => {
  (Notifications.getPermissionsAsync as jest.Mock).mockResolvedValue(denied);
  expect(await requestNotificationPermission()).toBe("settings");
  expect(Notifications.requestPermissionsAsync).not.toHaveBeenCalled();
});

test("Android creates a channel before asking permission", async () => {
  jest.replaceProperty(Platform, "OS", "android");
  await requestNotificationPermission();
  expect(Notifications.setNotificationChannelAsync).toHaveBeenCalledWith("workout-timers", expect.objectContaining({ name: "Workout timers" }));
  expect((Notifications.setNotificationChannelAsync as jest.Mock).mock.invocationCallOrder[0]).toBeLessThan(
    (Notifications.requestPermissionsAsync as jest.Mock).mock.invocationCallOrder[0],
  );
});

test("permission lookup errors are surfaced to the caller", async () => {
  (Notifications.getPermissionsAsync as jest.Mock).mockRejectedValueOnce(new Error("Unavailable"));
  await expect(requestNotificationPermission()).rejects.toThrow("Unavailable");
  expect(Notifications.requestPermissionsAsync).not.toHaveBeenCalled();
});
