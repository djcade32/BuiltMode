import { ThemedText } from "@/components/themed-text";
import { Border, Colors, Typography } from "@/constants/theme";
import {
  AppleHealthWorkoutAuthorizationStatus,
  getAppleHealthWorkoutAuthorizationStatus,
  requestAppleHealthWorkoutAuthorization,
} from "@/services/apple-health-service";
import { useAppleHealthPreferencesStore } from "@/stores/apple-health-preferences-store";
import { useAuthStore } from "@/stores/auth-store";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { Alert, AppState, Pressable, StyleSheet, Switch, View } from "react-native";

export default function AppleHealthSetting({ uid }: { uid: string }) {
  const optedIn = useAppleHealthPreferencesStore((state) => state.enabledByUid[uid] === true);
  const [status, setStatus] = useState<AppleHealthWorkoutAuthorizationStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const active = useRef(false);
  const changing = useRef(false);
  const version = useRef(0);

  const isCurrentAccount = useCallback(
    () => active.current && !!uid && useAuthStore.getState().user?.uid === uid,
    [uid],
  );

  const refresh = useCallback(async () => {
    if (changing.current || !isCurrentAccount()) return;
    const requestVersion = ++version.current;
    try {
      const currentStatus = await getAppleHealthWorkoutAuthorizationStatus();
      if (!isCurrentAccount() || requestVersion !== version.current) return;
      setStatus(currentStatus);
      setFailed(false);
    } catch {
      if (isCurrentAccount() && requestVersion === version.current) setFailed(true);
    }
  }, [isCurrentAccount]);

  useFocusEffect(
    useCallback(() => {
      active.current = true;
      void refresh();
      const subscription = AppState.addEventListener("change", (state) => {
        if (state === "active") void refresh();
      });
      return () => {
        active.current = false;
        ++version.current;
        subscription.remove();
      };
    }, [refresh]),
  );

  const finishChange = () => {
    changing.current = false;
    if (isCurrentAccount()) setBusy(false);
  };

  const enable = async () => {
    if (!isCurrentAccount()) return;
    try {
      const result = await requestAppleHealthWorkoutAuthorization();
      if (!isCurrentAccount()) return;
      setStatus(result);
      setFailed(false);
      if (result === "authorized") {
        useAppleHealthPreferencesStore.getState().setEnabled(uid, true);
      } else if (result === "denied") {
        Alert.alert(
          "Apple Health access is off",
          "Manage BuiltMode’s workout write access in the Health app. After allowing access, return here and turn on Apple Health.",
        );
      } else if (result === "unavailable") {
        Alert.alert(
          "Apple Health unavailable",
          "Apple Health is not available on this device or in this app build.",
        );
      }
    } catch {
      if (isCurrentAccount())
        Alert.alert("Unable to connect Apple Health", "Your connection could not be confirmed. Please try again.");
    } finally {
      finishChange();
    }
  };

  const changeEnabled = (value: boolean) => {
    if (!isCurrentAccount() || changing.current || status === null || failed || status === "unavailable") return;
    ++version.current;
    if (!value) {
      useAppleHealthPreferencesStore.getState().setEnabled(uid, false);
      return;
    }
    changing.current = true;
    setBusy(true);
    Alert.alert(
      "Connect Apple Health?",
      "Allow BuiltMode to save workouts from this account to this device’s Apple Health, including workout type, time, and duration. Only connect if this account’s workouts belong in your health history. Turning this off later won’t delete saved workouts.",
      [
        { text: "Cancel", style: "cancel", onPress: finishChange },
        { text: "Continue", onPress: enable },
      ],
      { cancelable: true, onDismiss: finishChange },
    );
  };

  const enabled = optedIn && status === "authorized";
  const disabled = busy || status === null || failed || status === "unavailable" || !uid;
  const subtitle =
    status === null
      ? "Checking Apple Health access..."
      : status === "unavailable"
        ? "Unavailable on this device or app build"
        : status === "denied"
          ? "Workout access is off in Apple Health"
          : enabled
            ? "Workout access enabled for this account"
            : "Connect this account to Apple Health";

  return (
    <View style={styles.row}>
      <View style={styles.icon}>
        <Ionicons name="heart" size={16} color={Colors.gray} />
      </View>
      <View style={styles.copy}>
        <ThemedText style={styles.title}>Apple Health</ThemedText>
        {failed ? (
          <Pressable accessibilityRole="button" onPress={() => void refresh()}>
            <ThemedText style={styles.subtitle}>Unable to check access. Tap to retry.</ThemedText>
          </Pressable>
        ) : (
          <ThemedText style={styles.subtitle}>{subtitle}</ThemedText>
        )}
      </View>
      <Switch
        accessibilityLabel="Apple Health"
        accessibilityState={{ disabled, checked: enabled }}
        value={enabled}
        disabled={disabled}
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
