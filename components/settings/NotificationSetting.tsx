import { ThemedText } from "@/components/themed-text";
import { Border, Colors, Typography } from "@/constants/theme";
import {
  areNotificationsEnabled,
  disableNotifications,
  requestNotificationPermission,
} from "@/services/notification-service";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { Alert, AppState, Linking, Pressable, StyleSheet, Switch, View } from "react-native";

export default function NotificationSetting({ uid }: { uid: string }) {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const busy = useRef(false);
  const active = useRef(false);
  const refreshVersion = useRef(0);
  const returningFromSettings = useRef(false);

  const refresh = useCallback(async () => {
    if (!uid || busy.current) return;
    const version = ++refreshVersion.current;
    try {
      const value = await areNotificationsEnabled(uid);
      if (!active.current || version !== refreshVersion.current) return;
      setEnabled(value);
      setFailed(false);
    } catch {
      if (active.current && version === refreshVersion.current) setFailed(true);
    } finally {
      if (active.current && version === refreshVersion.current) setLoading(false);
    }
  }, [uid]);

  const finishSettingsReturn = useCallback(async () => {
    if (busy.current) return;
    returningFromSettings.current = false;
    busy.current = true;
    ++refreshVersion.current;
    setLoading(true);
    try {
      // This return follows an explicit attempt to enable notifications.
      await requestNotificationPermission();
    } catch {
      if (active.current)
        Alert.alert("Unable to enable notifications", "Please try again. Your change could not be confirmed.");
    } finally {
      busy.current = false;
      if (active.current) await refresh();
    }
  }, [refresh]);

  useFocusEffect(
    useCallback(() => {
      active.current = true;
      void refresh();
      const subscription = AppState.addEventListener("change", (state) => {
        if (state !== "active" || busy.current) return;
        if (returningFromSettings.current) void finishSettingsReturn();
        else void refresh();
      });
      return () => {
        active.current = false;
        ++refreshVersion.current;
        subscription.remove();
      };
    }, [refresh, finishSettingsReturn]),
  );

  const openSettings = async () => {
    returningFromSettings.current = true;
    try {
      await Linking.openSettings();
    } catch {
      returningFromSettings.current = false;
      if (active.current)
        Alert.alert(
          "Unable to open Settings",
          "Please open your device Settings to enable BuiltMode notifications.",
        );
    }
  };

  const changeEnabled = async (value: boolean) => {
    if (!uid || busy.current || loading) return;
    busy.current = true;
    ++refreshVersion.current;
    setLoading(true);
    try {
      if (value) {
        const result = await requestNotificationPermission();
        if (result === "settings" && active.current) {
          Alert.alert(
            "Notifications are turned off",
            "Allow notifications for BuiltMode in your device Settings. This switch will update when you return.",
            [
              { text: "Cancel", style: "cancel" },
              { text: "Open Settings", onPress: openSettings },
            ],
          );
        }
      } else {
        await disableNotifications(uid);
      }
    } catch {
      if (active.current)
        Alert.alert(
          "Unable to update notifications",
          "Please check your connection and try again. Your change could not be confirmed.",
        );
    } finally {
      busy.current = false;
      if (active.current) await refresh();
    }
  };

  return (
    <View style={styles.row}>
      <View style={styles.icon}>
        <Ionicons name="notifications" size={16} color={Colors.gray} />
      </View>
      <View style={styles.copy}>
        <ThemedText style={styles.title}>Allow Notifications</ThemedText>
        {failed ? (
          <Pressable accessibilityRole="button" onPress={() => void refresh()}>
            <ThemedText style={styles.subtitle}>Unable to check. Tap to retry.</ThemedText>
          </Pressable>
        ) : (
          <ThemedText style={styles.subtitle}>
            {loading ? "Updating notifications..." : "Notifications for this account on this device"}
          </ThemedText>
        )}
      </View>
      <Switch
        accessibilityLabel="Allow notifications"
        accessibilityState={{ disabled: loading || failed || !uid, checked: enabled === true }}
        value={enabled === true}
        disabled={loading || failed || !uid}
        onValueChange={changeEnabled}
        trackColor={{ false: Colors.cardBorder, true: Colors.accent.primary }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: 12, alignItems: "center", padding: 16, width: "100%" },
  icon: {
    backgroundColor: Colors.background.primary,
    width: 40,
    height: 40,
    borderRadius: Border.radius.md,
    borderColor: Colors.cardBorder,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  copy: { flex: 1, gap: 5 },
  title: { fontSize: 14, fontFamily: Typography.family.primary.bold },
  subtitle: { fontSize: 10, fontFamily: Typography.family.secondary.regular, color: Colors.icon },
});
