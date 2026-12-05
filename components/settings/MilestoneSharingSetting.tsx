import { useCallback, useRef, useState } from "react";
import { Alert, AppState, Pressable, StyleSheet, Switch, View } from "react-native";
import { useFocusEffect } from "expo-router";
import { Feather } from "@expo/vector-icons";
import { ThemedText } from "@/components/themed-text";
import { Border, Colors, Typography } from "@/constants/theme";
import { getMilestoneSharingPreference, setMilestoneSharingPreference } from "@/services/milestone-service";
import { useUserStore } from "@/stores/user-store";

export default function MilestoneSharingSetting({ uid }: { uid: string }) {
  return <SharingSetting key={uid} uid={uid} />;
}

function SharingSetting({ uid }: { uid: string }) {
  const [enabled, setEnabled] = useState(false);
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const active = useRef(false);
  const busy = useRef(false);
  const version = useRef(0);
  const isCurrentAccount = useCallback(() => active.current && useUserStore.getState().user?.uid === uid, [uid]);

  const refresh = useCallback(async () => {
    if (!uid || busy.current || !isCurrentAccount()) return;
    const requestVersion = ++version.current;
    try {
      const preference = await getMilestoneSharingPreference(uid);
      if (!isCurrentAccount() || version.current !== requestVersion) return;
      setEnabled(preference.enabled);
      setFailed(false);
    } catch {
      if (isCurrentAccount() && version.current === requestVersion) setFailed(true);
    } finally {
      if (isCurrentAccount() && version.current === requestVersion) setLoading(false);
    }
  }, [uid, isCurrentAccount]);

  useFocusEffect(useCallback(() => {
    active.current = true;
    void refresh();
    const listener = AppState.addEventListener("change", (state) => {
      if (state === "active") void refresh();
    });
    return () => { active.current = false; ++version.current; listener.remove(); };
  }, [refresh]));

  const changeEnabled = async (value: boolean) => {
    if (!isCurrentAccount() || busy.current || loading || failed || value === enabled) return;
    busy.current = true;
    ++version.current;
    const previous = enabled;
    setEnabled(value);
    setPending(true);
    let needsRefresh = false;
    try {
      const saved = await setMilestoneSharingPreference(value);
      if (isCurrentAccount()) setEnabled(saved.enabled);
    } catch {
      needsRefresh = true;
      if (isCurrentAccount()) {
        setEnabled(previous);
        Alert.alert("Unable to update milestone sharing", "Your change could not be confirmed. Please try again.");
      }
    } finally {
      busy.current = false;
      setPending(false);
      if (isCurrentAccount()) {
        // A lost response can occur after the server saved the preference.
        if (needsRefresh) { setLoading(true); await refresh(); }
      }
    }
  };

  const disabled = loading || pending || failed || !uid;
  return (
    <View style={styles.row}>
      <View style={styles.icon}><Feather name="flag" size={16} color={Colors.gray} /></View>
      <View style={styles.copy}>
        <ThemedText style={styles.title}>Automatically Share Milestones</ThemedText>
        {failed ? (
          <Pressable accessibilityRole="button" onPress={() => void refresh()}>
            <ThemedText style={styles.subtitle}>Unable to load preference. Tap to retry.</ThemedText>
          </Pressable>
        ) : (
          <ThemedText style={styles.subtitle}>
            {loading ? "Checking sharing preference..." : "Share future milestones with your BuiltMode friends"}
          </ThemedText>
        )}
      </View>
      <Switch
        accessibilityLabel="Automatically Share Milestones"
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
    backgroundColor: Colors.background.primary, width: 40, height: 40,
    borderRadius: Border.radius.md, borderColor: Colors.cardBorder, borderWidth: 1,
    alignItems: "center", justifyContent: "center",
  },
  copy: { flex: 1, gap: 5 },
  title: { fontSize: 14, fontFamily: Typography.family.primary.bold },
  subtitle: { fontSize: 10, fontFamily: Typography.family.secondary.regular, color: Colors.icon },
});
