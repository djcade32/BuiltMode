import { usePendingMilestoneNotificationStore } from "@/stores/pending-milestone-notification-store";
import { subscribeToNotificationOpens, handleInitialNotification } from "@/services/notification-service";
import { onNotificationOpenedApp, getInitialNotification } from "@react-native-firebase/messaging";
import { useNotificationPreferencesStore } from "@/stores/notification-preferences-store";
import Toast from "react-native-toast-message";
import { openInboxNotification, registerPushToken, requestNotificationPermission, subscribeToPushTokenRefresh, disableNotifications, areNotificationsEnabled, subscribeToForegroundNotifications, scheduleDurationTimerExpiredNotification, scheduleWorkoutTimerNotification, ensureTimerNotificationChannel } from "@/services/notification-service";
import * as Notifications from "expo-notifications";
import { getAuth } from "firebase/auth";
import { httpsCallable } from "firebase/functions";
import { getToken, onTokenRefresh, onMessage } from "@react-native-firebase/messaging";
import { Platform } from "react-native";
import { router } from "expo-router";

jest.mock("@/lib/firebase", () => ({ functions: {} }));
jest.mock("@react-native-firebase/app", () => ({ getApp: jest.fn(() => ({})) }));
jest.mock("@react-native-firebase/messaging", () => ({
  getMessaging: jest.fn(() => ({})),
  getToken: jest.fn(),
  isDeviceRegisteredForRemoteMessages: jest.fn(() => true),
  registerDeviceForRemoteMessages: jest.fn(),
  onTokenRefresh: jest.fn(),
  onMessage: jest.fn(),
  onNotificationOpenedApp: jest.fn(),
  getInitialNotification: jest.fn(),
}));
jest.mock("expo-notifications", () => ({
  setNotificationHandler: jest.fn(),
  cancelAllScheduledNotificationsAsync: jest.fn(),
  scheduleNotificationAsync: jest.fn(),
  SchedulableTriggerInputTypes: { TIME_INTERVAL: "timeInterval" },
  getPermissionsAsync: jest.fn(),
  requestPermissionsAsync: jest.fn(),
  setNotificationChannelAsync: jest.fn(),
  deleteNotificationChannelAsync: jest.fn(),
  IosAuthorizationStatus: { PROVISIONAL: 3 },
  AndroidImportance: { DEFAULT: 3, HIGH: 4 },
  AndroidAudioUsage: { ALARM: 4 },
  AndroidAudioContentType: { SONIFICATION: 4 },
}));
jest.mock("expo-router", () => ({ router: { push: jest.fn() } }));
jest.mock("react-native-toast-message", () => ({ show: jest.fn(), hide: jest.fn() }));

const allowed = { granted: true, canAskAgain: true };
const undecided = { granted: false, canAskAgain: true };
const denied = { granted: false, canAskAgain: false };
const mockRegister = jest.fn();

beforeEach(() => {
  jest.clearAllMocks();
  useNotificationPreferencesStore.setState({ enabledByUid: {} });
  mockRegister.mockReset();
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
  (Notifications.getPermissionsAsync as jest.Mock).mockResolvedValueOnce(undecided).mockResolvedValue(allowed);
  await requestNotificationPermission();
  expect(Notifications.setNotificationChannelAsync).toHaveBeenCalledWith("workout-timer-alerts", expect.objectContaining({ name: "Workout timers" }));
  expect((Notifications.setNotificationChannelAsync as jest.Mock).mock.invocationCallOrder[0]).toBeLessThan(
    (Notifications.requestPermissionsAsync as jest.Mock).mock.invocationCallOrder[0],
  );
});

test("permission lookup errors are surfaced to the caller", async () => {
  (Notifications.getPermissionsAsync as jest.Mock).mockRejectedValueOnce(new Error("Unavailable"));
  await expect(requestNotificationPermission()).rejects.toThrow("Unavailable");
  expect(Notifications.requestPermissionsAsync).not.toHaveBeenCalled();
});

test("disabling unregisters the device, cancels local alerts, and persists only after success", async () => {
  await disableNotifications("alice");
  expect(httpsCallable).toHaveBeenCalledWith(expect.anything(), "unregisterPushToken");
  expect(mockRegister).toHaveBeenCalledWith({ token: "device-token" });
  expect(Notifications.cancelAllScheduledNotificationsAsync).toHaveBeenCalled();
  expect(useNotificationPreferencesStore.getState().enabledByUid.alice).toBe(false);
  expect(Toast.hide).toHaveBeenCalled();
});

test("failed disable is surfaced without claiming the preference was saved", async () => {
  mockRegister.mockRejectedValueOnce(new Error("Offline"));
  await expect(disableNotifications("alice")).rejects.toThrow("Offline");
  expect(useNotificationPreferencesStore.getState().enabledByUid.alice).toBeUndefined();
});

test("startup and refreshed tokens respect a persisted opt-out", async () => {
  useNotificationPreferencesStore.getState().setEnabled("alice", false);
  (Notifications.getPermissionsAsync as jest.Mock).mockResolvedValue(allowed);
  await registerPushToken();
  subscribeToPushTokenRefresh();
  await (onTokenRefresh as jest.Mock).mock.calls[0][1]();
  expect(httpsCallable).not.toHaveBeenCalledWith(expect.anything(), "registerPushToken");
  expect(Notifications.requestPermissionsAsync).not.toHaveBeenCalled();
  expect(useNotificationPreferencesStore.getState().enabledByUid.alice).toBe(false);
});

test("explicit enable replaces an opt-out only after successful registration", async () => {
  useNotificationPreferencesStore.getState().setEnabled("alice", false);
  (Notifications.getPermissionsAsync as jest.Mock).mockResolvedValue(allowed);
  mockRegister.mockRejectedValueOnce(new Error("Offline"));
  await expect(requestNotificationPermission()).rejects.toThrow("Offline");
  expect(useNotificationPreferencesStore.getState().enabledByUid.alice).toBe(false);
  await requestNotificationPermission();
  expect(await areNotificationsEnabled("alice")).toBe(true);
});

test("system permission overrides an enabled preference", async () => {
  useNotificationPreferencesStore.getState().setEnabled("alice", true);
  (Notifications.getPermissionsAsync as jest.Mock).mockResolvedValue(denied);
  expect(await areNotificationsEnabled("alice")).toBe(false);
});

test("turns off Expo's system banners while the app is open", () => {
  subscribeToForegroundNotifications();
  expect(Notifications.setNotificationHandler).toHaveBeenCalledWith(null);
});

test("disabled notifications suppress foreground banners and timer scheduling", async () => {
  useNotificationPreferencesStore.getState().setEnabled("alice", false);
  (Notifications.getPermissionsAsync as jest.Mock).mockResolvedValue(allowed);
  subscribeToForegroundNotifications();
  await (onMessage as jest.Mock).mock.calls[0][1]({ data: { recipientUid: "alice" }, notification: { title: "Hello" } });
  expect(Toast.show).not.toHaveBeenCalled();
  expect(await scheduleDurationTimerExpiredNotification({ secondsUntilExpiration: 5 })).toBeNull();
  expect(Notifications.scheduleNotificationAsync).not.toHaveBeenCalled();
});

test("enabled notifications still show banners and schedule timers", async () => {
  (Notifications.getPermissionsAsync as jest.Mock).mockResolvedValue(allowed);
  subscribeToForegroundNotifications();
  await (onMessage as jest.Mock).mock.calls[0][1]({ data: { recipientUid: "alice" }, notification: { title: "Hello" } });
  expect(Toast.show).toHaveBeenCalled();
  await scheduleDurationTimerExpiredNotification({ secondsUntilExpiration: 5 });
  expect(Notifications.scheduleNotificationAsync).toHaveBeenCalled();
});

test("an in-flight startup registration finishes before disabling removes the token", async () => {
  (Notifications.getPermissionsAsync as jest.Mock).mockResolvedValue(allowed);
  let finishRegistration!: () => void;
  let started!: () => void;
  const registrationStarted = new Promise<void>((resolve) => { started = resolve; });
  mockRegister.mockImplementationOnce(() => {
    started();
    return new Promise<void>((resolve) => { finishRegistration = resolve; });
  });
  const registration = registerPushToken();
  await registrationStarted;
  const disabling = disableNotifications("alice");
  expect(useNotificationPreferencesStore.getState().enabledByUid.alice).toBeUndefined();
  finishRegistration();
  await Promise.all([registration, disabling]);
  expect(httpsCallable).toHaveBeenLastCalledWith(expect.anything(), "unregisterPushToken");
  expect(useNotificationPreferencesStore.getState().enabledByUid.alice).toBe(false);
});

test("an account switch during token lookup cannot save another account's preference", async () => {
  (Notifications.getPermissionsAsync as jest.Mock).mockResolvedValue(allowed);
  (getToken as jest.Mock).mockImplementationOnce(async () => {
    (getAuth as jest.Mock).mockReturnValue({ currentUser: { uid: "bob" } });
    return "device-token";
  });
  await expect(requestNotificationPermission()).rejects.toThrow("account changed");
  expect(mockRegister).not.toHaveBeenCalled();
  expect(useNotificationPreferencesStore.getState().enabledByUid).toEqual({});
});

test.each(["open", "cold"])("milestone %s queues history navigation for the correct account", async (kind) => {
  usePendingMilestoneNotificationStore.setState({ pending: null, handled: [], isHydrated: true });
  const notification = { data: { type: "milestone_achieved", recipientUid: "alice", milestoneId: "mode_score_90" } };
  if (kind === "cold") {
    jest.mocked(getInitialNotification).mockResolvedValue(notification as any);
    await handleInitialNotification();
  } else {
    subscribeToNotificationOpens();
    (onNotificationOpenedApp as jest.Mock).mock.calls[0][1](notification);
  }
  expect(usePendingMilestoneNotificationStore.getState().pending).toMatchObject({ uid: "alice", milestoneId: "mode_score_90" });
});
test("a milestone notification for a different account is ignored", () => {
  usePendingMilestoneNotificationStore.setState({ pending: null, handled: [], isHydrated: true });
  subscribeToNotificationOpens();
  (onNotificationOpenedApp as jest.Mock).mock.calls[0][1]({ data: { type: "milestone_achieved", recipientUid: "bob", milestoneId: "mode_score_90" } });
  expect(usePendingMilestoneNotificationStore.getState().pending).toBeNull();
});

test("tapping a friend request opens the sender for the correct account", () => {
  subscribeToNotificationOpens();
  const open = (onNotificationOpenedApp as jest.Mock).mock.calls[0][1];
  open({ data: { type: "friend_request", fromUid: "sender", targetUid: "bob", screen: "friendsList" } });
  expect(router.push).not.toHaveBeenCalled();
  open({ data: { type: "friend_request", fromUid: "sender", targetUid: "alice", screen: "friendsList" } });
  expect(router.push).toHaveBeenCalledTimes(1);
  expect(router.push).toHaveBeenCalledWith({
    pathname: "/(protected)/(tabs)/(feed)/findFriends", params: { inviteUid: "sender" },
  }, { withAnchor: true });
});

test.each([
  ["an accepted request", { type: "accepted_friend_request", fromUid: "sender" }],
  ["a request without a sender", { type: "friend_request" }],
])("tapping %s opens the friends list", (_name, data) => {
  subscribeToNotificationOpens();
  (onNotificationOpenedApp as jest.Mock).mock.calls[0][1]({ data: { ...data, targetUid: "alice", screen: "friendsList" } });
  expect(router.push).toHaveBeenCalledWith("/(protected)/(tabs)/(feed)/friendsList", { withAnchor: true });
});

test("an inbox friend request opens the sender, like a lock screen tap", () => {
  openInboxNotification({ type: "friend_request", fromUid: "sender", recipientUid: "alice" });
  expect(router.push).toHaveBeenCalledWith({
    pathname: "/(protected)/(tabs)/(feed)/findFriends", params: { inviteUid: "sender" },
  }, { withAnchor: true });
});

test("an inbox milestone opens every time, even after its push was already handled", () => {
  usePendingMilestoneNotificationStore.setState({ pending: null, handled: ["alice:mode_score_90"], isHydrated: true });
  openInboxNotification({ type: "milestone_achieved", recipientUid: "alice", milestoneId: "mode_score_90" });
  expect(router.push).toHaveBeenCalledWith("/(protected)/(tabs)/(profile)/milestoneHistory", { withAnchor: true });
});

const crewsList = (crewId?: string) => ({
  pathname: "/(protected)/(tabs)/(feed)/friendsList",
  params: crewId ? { tab: "crews", crewId } : { tab: "crews" },
});
const crewDetails = { pathname: "/(protected)/(tabs)/(feed)/crews/[id]", params: { id: "crew1" } };

test.each([
  ["crew_invite", crewsList("crew1")],
  ["crew_invite_accepted", crewDetails],
  ["crew_ownership_transferred", crewDetails],
  ["crew_weekly_recap", crewDetails],
  ["crew_nudge", crewDetails],
  ["crew_workout", crewDetails],
  ["crew_pledge", crewDetails],
  ["crew_removed", crewsList()],
  ["crew_deleted", crewsList()],
])("a %s notification opens the right crew screen", (type, destination) => {
  openInboxNotification({ type, crewId: "crew1", recipientUid: "alice" });
  expect(router.push).toHaveBeenCalledWith(destination, { withAnchor: true });
});

test("a crew invitation tapped on the lock screen opens it for the correct account only", () => {
  subscribeToNotificationOpens();
  const open = (onNotificationOpenedApp as jest.Mock).mock.calls[0][1];
  open({ data: { type: "crew_invite", crewId: "crew1", targetUid: "bob", screen: "crews" } });
  expect(router.push).not.toHaveBeenCalled();
  open({ data: { type: "crew_invite", crewId: "crew1", targetUid: "alice", screen: "crews" } });
  expect(router.push).toHaveBeenCalledWith(crewsList("crew1"), { withAnchor: true });
});

test("tapping the year recap opens it for the correct account, not Home", () => {
  subscribeToNotificationOpens();
  const open = (onNotificationOpenedApp as jest.Mock).mock.calls[0][1];
  open({ data: { type: "year_recap", screen: "home", recipientUid: "bob" } });
  expect(router.push).not.toHaveBeenCalled();
  open({ data: { type: "year_recap", screen: "home", recipientUid: "alice" } });
  expect(router.push).toHaveBeenCalledTimes(1);
  expect(router.push).toHaveBeenCalledWith("/(protected)/yearRecap");
});

test("tapping the weekly target reminder opens Home for the correct account", () => {
  subscribeToNotificationOpens();
  const open = (onNotificationOpenedApp as jest.Mock).mock.calls[0][1];
  open({ data: { type: "weekly_target_reminder", screen: "home", recipientUid: "bob" } });
  expect(router.push).not.toHaveBeenCalled();
  open({ data: { type: "weekly_target_reminder", screen: "home", recipientUid: "alice" } });
  expect(router.push).toHaveBeenCalledWith("/(protected)/(tabs)");
});

test("tapping the weekly plan reminder opens Settings for the correct account", () => {
  subscribeToNotificationOpens();
  const open = (onNotificationOpenedApp as jest.Mock).mock.calls[0][1];
  open({ data: { type: "weekly_plan_reminder", recipientUid: "bob" } });
  expect(router.push).not.toHaveBeenCalled();
  open({ data: { type: "weekly_plan_reminder", recipientUid: "alice" } });
  expect(router.push).toHaveBeenCalledWith("/(protected)/(tabs)/(profile)/settings", { withAnchor: true });
});


test.each(["manual", "rest"] as const)("schedules %s timers with the appropriate notification", async (kind) => {
  (Notifications.getPermissionsAsync as jest.Mock).mockResolvedValue(allowed);
  useNotificationPreferencesStore.getState().setEnabled("alice", true);
  jest.spyOn(Date, "now").mockReturnValue(100000);
  await scheduleWorkoutTimerNotification({ endsAtMs: 160000, kind, label: "Bench Press" });
  expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledWith(expect.objectContaining({
    // The app plays the bell itself, so the banner must stay silent.
    content: expect.objectContaining({ title: kind === "rest" ? "Rest complete" : "Timer complete", sound: false }),
    trigger: expect.objectContaining({ seconds: 60, channelId: "workout-timer-alerts" }),
  }));
});

test("Android duration timer notifications ring the bell themselves", async () => {
  jest.replaceProperty(Platform, "OS", "android");
  (Notifications.getPermissionsAsync as jest.Mock).mockResolvedValue(allowed);
  useNotificationPreferencesStore.getState().setEnabled("alice", true);
  await scheduleDurationTimerExpiredNotification({ secondsUntilExpiration: 5 });
  expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledWith(expect.objectContaining({
    content: expect.objectContaining({ sound: "double_bell.mp3" }),
  }));
});

test("Android leaves rest and manual timer bells to the workout card's native countdown", async () => {
  jest.replaceProperty(Platform, "OS", "android");
  (Notifications.getPermissionsAsync as jest.Mock).mockResolvedValue(allowed);
  useNotificationPreferencesStore.getState().setEnabled("alice", true);
  expect(await scheduleWorkoutTimerNotification({ endsAtMs: Date.now() + 60000, kind: "rest", label: "Bench Press" })).toBeNull();
  expect(Notifications.scheduleNotificationAsync).not.toHaveBeenCalled();
});

test("Android timer channel uses the alarm stream so Silent Mode does not mute it", async () => {
  jest.replaceProperty(Platform, "OS", "android");
  await ensureTimerNotificationChannel();
  expect(Notifications.setNotificationChannelAsync).toHaveBeenCalledWith("workout-timer-alerts", expect.objectContaining({
    importance: Notifications.AndroidImportance.HIGH,
    sound: "double_bell.mp3",
    audioAttributes: { usage: Notifications.AndroidAudioUsage.ALARM, contentType: Notifications.AndroidAudioContentType.SONIFICATION },
  }));
  // The old channel's sound can't be changed, so it is removed.
  expect(Notifications.deleteNotificationChannelAsync).toHaveBeenCalledWith("workout-timers");
});

test("iOS has no timer channel to create", async () => {
  await ensureTimerNotificationChannel();
  expect(Notifications.setNotificationChannelAsync).not.toHaveBeenCalled();
});

test("workout timers respect disabled notifications and never prompt", async () => {
  (Notifications.getPermissionsAsync as jest.Mock).mockResolvedValue(allowed);
  useNotificationPreferencesStore.getState().setEnabled("alice", false);
  expect(await scheduleWorkoutTimerNotification({ endsAtMs: Date.now() + 60000, kind: "manual", label: "Manual" })).toBeNull();
  expect(Notifications.scheduleNotificationAsync).not.toHaveBeenCalled();
  expect(Notifications.requestPermissionsAsync).not.toHaveBeenCalled();
});

test("does not schedule an alert after its deadline has elapsed", async () => {
  (Notifications.getPermissionsAsync as jest.Mock).mockResolvedValue(allowed);
  useNotificationPreferencesStore.getState().setEnabled("alice", true);
  expect(await scheduleWorkoutTimerNotification({ endsAtMs: Date.now() - 1000, kind: "rest", label: "Press" })).toBeNull();
  expect(Notifications.scheduleNotificationAsync).not.toHaveBeenCalled();
});
