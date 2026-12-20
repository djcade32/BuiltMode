import { subscribeToUnseenNotificationCount } from "@/services/notification-inbox-service";
import * as Notifications from "expo-notifications";
import { useEffect } from "react";

function setBadge(count: number) {
  Notifications.setBadgeCountAsync(count).catch((error) => console.warn("Unable to set app icon badge:", error));
}

/**
 * Keeps the app icon badge equal to the bell's unseen count while the app is open.
 * Pushes set the badge while the app is closed; this corrects it once notifications are seen.
 */
export default function AppIconBadgeSync({ uid }: { uid: string }) {
  useEffect(() => {
    const unsubscribe = subscribeToUnseenNotificationCount(uid, setBadge, (error) => {
      setBadge(0);
      console.warn("Unable to load unseen notification count for the app icon:", error);
    });
    return () => {
      unsubscribe();
      // Runs on sign-out, so one account's count never stays on the icon for the next.
      setBadge(0);
    };
  }, [uid]);
  return null;
}
