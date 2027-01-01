import { usePendingMilestoneNotificationStore } from "@/stores/pending-milestone-notification-store";
import { getAuth } from "firebase/auth";
import { httpsCallable } from "firebase/functions";
import { Platform } from "react-native";

import { functions } from "@/lib/firebase";
import { useNotificationPreferencesStore, wantsNotifications } from "@/stores/notification-preferences-store";

import { getApp } from "@react-native-firebase/app";
import {
  FirebaseMessagingTypes,
  getInitialNotification,
  getMessaging,
  getToken,
  isDeviceRegisteredForRemoteMessages,
  onMessage,
  onNotificationOpenedApp,
  onTokenRefresh,
  registerDeviceForRemoteMessages,
} from "@react-native-firebase/messaging";
import * as Notifications from "expo-notifications";
import { router } from "expo-router";
import Toast from "react-native-toast-message";

type NotificationData = FirebaseMessagingTypes.RemoteMessage["data"];

// Android won't change a channel's sound after creation, so a new sound setup needs a new id.
const TIMER_CHANNEL_ID = "workout-timer-alerts";
const LEGACY_TIMER_CHANNEL_ID = "workout-timers";

/**
 * iOS banners stay silent because the app plays the bell itself (services/timer-audio.ts).
 * Android rings from the notification, on the alarm stream that Silent Mode does not mute.
 */
function getTimerNotificationSound() {
  return Platform.OS === "android" ? "double_bell.mp3" : false;
}

/** Creates the Android timer channel. Safe to call repeatedly; does nothing on iOS. */
export async function ensureTimerNotificationChannel(): Promise<void> {
  if (Platform.OS !== "android") return;
  await Notifications.setNotificationChannelAsync(TIMER_CHANNEL_ID, {
    name: "Workout timers",
    importance: Notifications.AndroidImportance.HIGH,
    sound: "double_bell.mp3",
    audioAttributes: {
      usage: Notifications.AndroidAudioUsage.ALARM,
      contentType: Notifications.AndroidAudioContentType.SONIFICATION,
    },
  });
  await Notifications.deleteNotificationChannelAsync(LEGACY_TIMER_CHANNEL_ID);
}

function hasNotificationPermission(permission: Notifications.NotificationPermissionsStatus): boolean {
  return permission.granted || permission.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL;
}

// Serialize token changes so an older startup/refresh cannot undo a toggle.
let notificationOperation: Promise<unknown> = Promise.resolve();
function runNotificationOperation<T>(operation: () => Promise<T>): Promise<T> {
  const result = notificationOperation.then(operation);
  notificationOperation = result.catch(() => {});
  return result;
}

function requireCurrentUser(uid: string) {
  if (getAuth().currentUser?.uid !== uid) throw new Error("The signed-in account changed. Please try again.");
}

export async function areNotificationsEnabled(uid: string): Promise<boolean> {
  const permission = await Notifications.getPermissionsAsync();
  requireCurrentUser(uid);
  return wantsNotifications(uid) && hasNotificationPermission(permission);
}

async function removeCurrentPushToken(uid: string) {
  requireCurrentUser(uid);
  const token = await getToken(getMessaging(getApp()));
  requireCurrentUser(uid);
  if (!token) throw new Error("Unable to identify this device's push token.");
  const unregister = httpsCallable<{ token: string }, { success: boolean }>(functions, "unregisterPushToken");
  await unregister({ token });
}

export async function disableNotifications(uid: string): Promise<void> {
  return runNotificationOperation(async () => {
    requireCurrentUser(uid);
    await Notifications.cancelAllScheduledNotificationsAsync();
    await removeCurrentPushToken(uid);
    requireCurrentUser(uid);
    useNotificationPreferencesStore.getState().setEnabled(uid, false);
    Toast.hide();
  });
}

// Only call this from an explicit user action, never from startup or token refresh.
export async function requestNotificationPermission(): Promise<"enabled" | "denied" | "settings"> {
  const uid = getAuth().currentUser?.uid;
  if (!uid) throw new Error("Please sign in first.");
  let permission = await Notifications.getPermissionsAsync();
  requireCurrentUser(uid);
  if (!hasNotificationPermission(permission)) {
    if (!permission.canAskAgain) return "settings";

    // Android needs a channel before requesting notification permission.
    await ensureTimerNotificationChannel();
    permission = await Notifications.requestPermissionsAsync({
      ios: { allowAlert: true, allowBadge: true, allowSound: true },
    });
  }

  if (!hasNotificationPermission(permission)) return "denied";
  await runNotificationOperation(async () => {
    try {
      requireCurrentUser(uid);
      const token = await getCurrentFcmToken();
      requireCurrentUser(uid);
      if (!token) throw new Error("Unable to register notifications. Please try again.");
      const register = httpsCallable<{ token: string; platform: string }, { success: boolean }>(functions, "registerPushToken");
      await register({ token, platform: Platform.OS });
      requireCurrentUser(uid);
      useNotificationPreferencesStore.getState().setEnabled(uid, true);
    } catch (error) {
      // OS permission alone must not make a failed enable look successful.
      // A later synchronization also cleans up an unconfirmed registration.
      if (getAuth().currentUser?.uid === uid) {
        useNotificationPreferencesStore.getState().setEnabled(uid, false);
      }
      throw error;
    }
  });
  return "enabled";
}

export async function registerPushToken(): Promise<void> {
  const auth = getAuth();
  const uid = auth.currentUser?.uid;

  if (!uid) {
    return;
  }

  try {
    await runNotificationOperation(async () => {
      requireCurrentUser(uid);
      if (!wantsNotifications(uid)) {
        await Notifications.cancelAllScheduledNotificationsAsync();
        await removeCurrentPushToken(uid);
        return;
      }
      const token = await getCurrentFcmToken();
      if (!token) return;
      requireCurrentUser(uid);
      const register = httpsCallable<{ token: string; platform: string }, { success: boolean }>(functions, "registerPushToken");
      await register({ token, platform: Platform.OS });
    });
  } catch (error) {
    console.warn("Failed to synchronize push token:", error);
  }
}

/**
 * Call this during logout before signing the user out.
 *
 * This removes the current device token from the current user's active push tokens.
 * It also disables the global token assignment if the global registry still belongs
 * to the current uid.
 */
export async function unregisterPushToken(): Promise<void> {
  const auth = getAuth();
  const uid = auth.currentUser?.uid;

  if (!uid) {
    return;
  }

  try {
    await runNotificationOperation(() => removeCurrentPushToken(uid));
  } catch (error) {
    console.warn("Failed to unregister push token:", error);
  }
}

export function subscribeToPushTokenRefresh(): () => void {
  try {
    const app = getApp();
    const messaging = getMessaging(app);

    return onTokenRefresh(messaging, async () => {
      await registerPushToken();
    });
  } catch (error) {
    console.warn("Unable to subscribe to push token refresh:", error);
    return () => {};
  }
}

export function subscribeToNotificationOpens(): () => void {
  const app = getApp();
  const messaging = getMessaging(app);

  return onNotificationOpenedApp(messaging, (remoteMessage) => {
    if (!isNotificationForCurrentUser(remoteMessage.data)) {
      return;
    }

    handleNotificationNavigation(remoteMessage.data);
  });
}

export async function handleInitialNotification(): Promise<void> {
  const app = getApp();
  const messaging = getMessaging(app);

  const remoteMessage = await getInitialNotification(messaging);

  if (!remoteMessage) return;

  if (!isNotificationForCurrentUser(remoteMessage.data)) {
    return;
  }

  handleNotificationNavigation(remoteMessage.data);
}

export function subscribeToForegroundNotifications(): () => void {
  // Expo shows system banners while the app is open by default. BuiltMode shows its own below,
  // so turn Expo's off to avoid showing both.
  Notifications.setNotificationHandler(null);

  const app = getApp();
  const messaging = getMessaging(app);

  return onMessage(messaging, async (remoteMessage: FirebaseMessagingTypes.RemoteMessage) => {
    if (!isNotificationForCurrentUser(remoteMessage.data)) {
      return;
    }

    const uid = getAuth().currentUser?.uid;
    if (!uid) return;
    try {
      if (!(await areNotificationsEnabled(uid))) return;
    } catch {
      return;
    }

    const title = remoteMessage.notification?.title ?? "BuiltMode";
    const body = remoteMessage.notification?.body ?? "";

    Toast.show({
      type: "in_app",
      text1: title,
      text2: body,
      visibilityTime: 4000,
      props: {
        action: () => {
          Toast.hide();
          handleNotificationNavigation(remoteMessage.data);
        },
        actionText: "View",
      },
    });
  });
}

export async function scheduleDurationTimerExpiredNotification(input: { secondsUntilExpiration: number }) {
  const uid = getAuth().currentUser?.uid;
  if (!uid) return null;
  return runNotificationOperation(async () => {
    if (!(await areNotificationsEnabled(uid))) return null;
    return Notifications.scheduleNotificationAsync({
      content: {
        title: "Round complete",
        body: "Great work!",
        sound: getTimerNotificationSound(),
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
        seconds: Math.max(1, input.secondsUntilExpiration),
        channelId: TIMER_CHANNEL_ID,
      },
    });
  });
}

export async function scheduleWorkoutTimerNotification(input: {
  endsAtMs: number;
  kind: "manual" | "rest";
  label: string;
}) {
  // Android's workout card rings the bell itself (WorkoutTimerService), on time even in Doze.
  if (Platform.OS === "android") return null;
  const uid = getAuth().currentUser?.uid;
  if (!uid) return null;
  return runNotificationOperation(async () => {
    if (!(await areNotificationsEnabled(uid))) return null;
    // Permission checks can be slow; schedule against the original deadline.
    const seconds = Math.ceil((input.endsAtMs - Date.now()) / 1000);
    if (seconds <= 0) return null;
    return Notifications.scheduleNotificationAsync({
      content: {
        title: input.kind === "rest" ? "Rest complete" : "Timer complete",
        body: input.kind === "rest" ? `${input.label} · Ready for your next set.` : "Your workout timer has finished.",
        sound: getTimerNotificationSound(),
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
        seconds,
        channelId: TIMER_CHANNEL_ID,
      },
    });
  });
}

export async function cancelDurationTimerNotification(notificationId?: string | null) {
  if (!notificationId) return;

  await Notifications.cancelScheduledNotificationAsync(notificationId);
}

// Puts the tab's main screen underneath. Without it, a tab that has not been opened yet
// would hold only the notification's screen, with no way back to the main one.
const KEEP_TAB_ROOT = { withAnchor: true };

/** Opens a notification from the inbox, going to the same place as tapping it on the lock screen. */
export function openInboxNotification(data: NotificationData): void {
  // The pending-milestone store ignores milestones that were already opened, but inbox rows can be tapped again.
  if (data?.type === "milestone_achieved") {
    router.push("/(protected)/(tabs)/(profile)/milestoneHistory", KEEP_TAB_ROOT);
    return;
  }
  handleNotificationNavigation(data);
}

// HELPERS

async function getCurrentFcmToken(): Promise<string | null> {
  const permission = await Notifications.getPermissionsAsync();
  if (!hasNotificationPermission(permission)) return null;

  const app = getApp();
  const messaging = getMessaging(app);

  if (Platform.OS === "ios") {
    const isRegisteredBefore = isDeviceRegisteredForRemoteMessages(messaging);

    if (!isRegisteredBefore) {
      await registerDeviceForRemoteMessages(messaging);
    }

    const isRegisteredAfter = isDeviceRegisteredForRemoteMessages(messaging);

    if (!isRegisteredAfter) {
      console.warn("Device is still not registered for remote messages after registration attempt.");
      return null;
    }
  }

  const token = await getToken(messaging);

  if (!token) {
    console.log("No FCM token returned.");
    return null;
  }

  return token;
}

function isNotificationForCurrentUser(data?: NotificationData): boolean {
  const auth = getAuth();
  const currentUid = auth.currentUser?.uid;

  if (!currentUid) {
    return false;
  }

  /**
   * Your Cloud Functions should include one of these fields in notification data.
   *
   * Recommended:
   * data: {
   *   targetUid: recipientUid,
   *   type: "friend_request",
   *   screen: "friendsList"
   * }
   */
  const targetUid = data?.targetUid ?? data?.recipientUid ?? data?.uid;

  /**
   * If no target uid exists, allow for backward compatibility.
   * Once all push payloads include targetUid, you can change this to false.
   */
  if (!targetUid) {
    return true;
  }

  return targetUid === currentUid;
}

function handleNotificationNavigation(data?: NotificationData): void {
  const type = data?.type;
  const screen = data?.screen;
  if (type === "milestone_achieved") {
    const uid = data?.recipientUid;
    const milestoneId = data?.milestoneId;
    if (typeof uid === "string" && typeof milestoneId === "string" && getAuth().currentUser?.uid === uid) {
      usePendingMilestoneNotificationStore.getState().receive(uid, milestoneId);
    }
    return;
  }

  const crewId = typeof data?.crewId === "string" ? data.crewId : null;

  // Open the Crews list with the invitation's Join / Decline sheet already showing.
  if (type === "crew_invite") {
    router.push(
      { pathname: "/(protected)/(tabs)/(feed)/friendsList", params: { tab: "crews", ...(crewId ? { crewId } : {}) } },
      KEEP_TAB_ROOT,
    );
    return;
  }

  // The crew still exists and the user is in it, so open its details.
  const opensCrew = type === "crew_invite_accepted" || type === "crew_ownership_transferred"
    || type === "crew_weekly_recap" || type === "crew_nudge"
    || type === "crew_workout" || type === "crew_pledge";
  if (opensCrew && crewId) {
    router.push({ pathname: "/(protected)/(tabs)/(feed)/crews/[id]", params: { id: crewId } }, KEEP_TAB_ROOT);
    return;
  }

  // The user is no longer in the crew (or it's gone), so show their remaining crews.
  if (type === "crew_removed" || type === "crew_deleted" || screen === "crews") {
    router.push({ pathname: "/(protected)/(tabs)/(feed)/friendsList", params: { tab: "crews" } }, KEEP_TAB_ROOT);
    return;
  }

  // Open the sender so the user can accept or decline right away.
  if (type === "friend_request" && typeof data?.fromUid === "string") {
    router.push({ pathname: "/(protected)/(tabs)/(feed)/findFriends", params: { inviteUid: data.fromUid } }, KEEP_TAB_ROOT);
    return;
  }

  if (
    type === "friend_request" ||
    type === "friend_request_received" ||
    screen === "friend_request" ||
    screen === "friendsList"
  ) {
    router.push("/(protected)/(tabs)/(feed)/friendsList", KEEP_TAB_ROOT);
    return;
  }

  // Sent with screen "home" too, so app versions without the recap still open somewhere useful.
  if (type === "year_recap") {
    router.push("/(protected)/yearRecap");
    return;
  }

  if (type === "official_week_started" || screen === "home") {
    router.push("/(protected)/(tabs)");
    return;
  }

  // Settings holds both the weekly target and the home timezone.
  if (type === "weekly_plan_reminder") {
    router.push("/(protected)/(tabs)/(profile)/settings", KEEP_TAB_ROOT);
  }
}
