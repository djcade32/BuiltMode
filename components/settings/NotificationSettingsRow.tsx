import SettingsRow from "@/components/settings/SettingsRow";
import { areNotificationsEnabled } from "@/services/notification-service";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { AppState } from "react-native";

/** Opens the Notifications screen and shows whether notifications are on for this device. */
export default function NotificationSettingsRow({ uid }: { uid: string }) {
  const router = useRouter();
  // Null until the first check finishes, or when a check fails.
  const [enabled, setEnabled] = useState<boolean | null>(null);

  // Check again when the user comes back from the Notifications screen or their device settings.
  useFocusEffect(
    useCallback(() => {
      let isActive = true;
      const refresh = async () => {
        const value = await areNotificationsEnabled(uid).catch(() => null);
        if (isActive) setEnabled(value);
      };

      void refresh();
      const subscription = AppState.addEventListener("change", (state) => {
        if (state === "active") void refresh();
      });
      return () => {
        isActive = false;
        subscription.remove();
      };
    }, [uid]),
  );

  return (
    <SettingsRow
      title="Notifications"
      subtitle={enabled === null ? "Choose what you hear about" : enabled ? "On" : "Off"}
      preIcon={{ familyIcon: Ionicons, name: "notifications" }}
      onPress={() => router.push("/(protected)/(tabs)/(profile)/notificationSettings")}
    />
  );
}
