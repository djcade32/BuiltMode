import { ThemedText } from "@/components/themed-text";
import { Border, Colors, Typography } from "@/constants/theme";
import { setWeeklyTargetReminder } from "@/services/user-service";
import { useUserStore } from "@/stores/user-store";
import { Feather } from "@expo/vector-icons";
import { useState } from "react";
import { Alert, StyleSheet, Switch, View } from "react-native";

/** Turns the Saturday weekly target reminder on or off for the whole account. */
export default function WeeklyTargetReminderSetting({ uid }: { uid: string }) {
  // Accounts that never chose have no saved value, which means on.
  const savedEnabled = useUserStore((state) => state.user?.weeklyTargetReminderEnabled !== false);
  // The choice being saved, shown right away while the request is in flight.
  const [pendingEnabled, setPendingEnabled] = useState<boolean | null>(null);

  const enabled = pendingEnabled ?? savedEnabled;
  const disabled = pendingEnabled !== null || !uid;

  const changeEnabled = async (value: boolean) => {
    if (disabled) return;
    setPendingEnabled(value);
    try {
      const saved = await setWeeklyTargetReminder(value);
      const { user, setUser } = useUserStore.getState();
      // The account may have changed while the request was in flight.
      if (user?.uid === uid) setUser({ ...user, weeklyTargetReminderEnabled: saved });
    } catch {
      if (useUserStore.getState().user?.uid === uid) {
        Alert.alert("Unable to update reminder", "Your change could not be confirmed. Please try again.");
      }
    } finally {
      setPendingEnabled(null);
    }
  };

  return (
    <View style={styles.row}>
      <View style={styles.icon}>
        <Feather name="target" size={16} color={Colors.gray} />
      </View>
      <View style={styles.copy}>
        <ThemedText style={styles.title}>Weekly Target Reminder</ThemedText>
        <ThemedText style={styles.subtitle}>Saturdays at 10 AM, only if your target is still in reach</ThemedText>
      </View>
      <Switch
        accessibilityLabel="Weekly target reminder"
        accessibilityState={{ disabled, checked: enabled }}
        value={enabled}
        disabled={disabled}
        onValueChange={(value) => void changeEnabled(value)}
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
