import { BottomSheetScrollView } from "@gorhom/bottom-sheet";
import { useRef, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Border, Colors, Typography } from "@/constants/theme";
import { formatRestDuration } from "@/lib/utils/restTimer";
import { ThemedText } from "../themed-text";
import AppBottomSheet, { AppBottomSheetRef } from "../ui/AppBottomSheet";
import ThemedButton from "../ui/ThemedButton";

type Props = {
  mode?: "configure" | "manual";
  name: string;
  seconds?: number;
  isSuperset: boolean;
  onSave: (seconds: number | undefined) => void;
  onClose: () => void;
};

// Mount only while open so canceled edits never survive reopening the sheet.
export default function RestTimerSheet({ mode = "configure", name, seconds, isSuperset, onSave, onClose }: Props) {
  const [duration, setDuration] = useState(seconds ?? 60);
  const insets = useSafeAreaInsets();
  const sheetRef = useRef<AppBottomSheetRef>(null);
  const close = () => sheetRef.current?.dismiss();
  const save = (value: number | undefined) => {
    onSave(value);
    close();
  };
  return (
    <AppBottomSheet ref={sheetRef} onClose={onClose}>
      <BottomSheetScrollView contentContainerStyle={[styles.content, { paddingBottom: Math.max(insets.bottom, 20) }]}>
        <View style={styles.header}>
          <ThemedText style={styles.title}>{mode === "manual" ? "Workout Timer" : "Rest Timer"}</ThemedText>
          <Pressable accessibilityRole="button" onPress={close} hitSlop={12}>
            <ThemedText style={styles.accent}>CLOSE</ThemedText>
          </Pressable>
        </View>
        <ThemedText type="defaultSemiBold">{name}</ThemedText>
        <ThemedText style={styles.muted}>{mode === "manual" ? "Choose a duration to start your timer." : `Configure rest between ${isSuperset ? "rounds" : "sets"}.`}</ThemedText>
        <View style={styles.controls}>
          <Pressable accessibilityRole="button" accessibilityLabel="Decrease rest by 15 seconds"
            disabled={duration <= 15} accessibilityState={{ disabled: duration <= 15 }}
            style={[styles.control, duration <= 15 && styles.disabled]}
            onPress={() => setDuration((value) => Math.max(15, value - 15))}>
            <ThemedText>−15s</ThemedText>
          </Pressable>
          <View style={styles.duration}>
            <ThemedText style={styles.time}>{formatRestDuration(duration)}</ThemedText>
            <ThemedText style={styles.muted}>{mode === "manual" ? "TIMER DURATION" : "REST DURATION"}</ThemedText>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="Increase rest by 15 seconds"
            style={styles.control} onPress={() => setDuration((value) => value + 15)}>
            <ThemedText>+15s</ThemedText>
          </Pressable>
        </View>
        <View style={styles.presets}>
          {[30, 60, 90, 120, 180, 300].map((value) => (
            <Pressable key={value} accessibilityRole="button"
              accessibilityLabel={`Set rest to ${formatRestDuration(value)}`}
              accessibilityState={{ selected: duration === value }}
              style={[styles.preset, duration === value && styles.selected]}
              onPress={() => setDuration(value)}>
              <ThemedText>{formatRestDuration(value)}</ThemedText>
            </Pressable>
          ))}
        </View>
        <ThemedButton title={mode === "manual" ? "START TIMER" : "SAVE REST TIMER"} onPress={() => save(duration)} />
        {mode === "configure" && seconds !== undefined && (
          <Pressable accessibilityRole="button" style={styles.clear} onPress={() => save(undefined)}>
            <ThemedText style={styles.accent}>CLEAR REST TIMER</ThemedText>
          </Pressable>
        )}
        <ThemedText style={styles.muted}>
          {mode === "manual" ? "Configured rest will replace this timer after a set or round."
            : `Applies to this ${isSuperset ? "superset" : "exercise"} for the current workout.`}
        </ThemedText>
      </BottomSheetScrollView>
    </AppBottomSheet>
  );
}

const styles = StyleSheet.create({
  content: { gap: 14, paddingHorizontal: 20, paddingTop: 12 },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  title: { fontSize: 20, fontFamily: Typography.family.primary.bold },
  accent: { color: Colors.accent.primary, fontSize: 12 },
  muted: { color: Colors.icon, fontSize: 12 },
  controls: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12 },
  control: { padding: 14, borderRadius: Border.radius.md, backgroundColor: Colors.background.secondary },
  disabled: { opacity: 0.4 },
  duration: { flex: 1, alignItems: "center", gap: 8 },
  time: { fontSize: 36, lineHeight: 44, fontFamily: Typography.family.primary.bold },
  presets: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  preset: { flexGrow: 1, minWidth: "28%", alignItems: "center", padding: 12,
    borderRadius: Border.radius.md, borderWidth: 1, borderColor: Colors.inputBorder },
  selected: { borderColor: Colors.accent.primary, backgroundColor: "rgba(198,163,74,0.12)" },
  clear: { alignItems: "center", padding: 12 },
});
