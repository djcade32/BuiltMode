import { useEffect, useState } from "react";
import { Keyboard, Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { MaterialIcons, MaterialCommunityIcons } from "@expo/vector-icons";
import { Colors, Typography } from "@/constants/theme";
import { formatRestDuration, type WorkoutTimer } from "@/lib/utils/restTimer";
import { ThemedText } from "../themed-text";

type Props = {
  timer: WorkoutTimer | null;
  remainingSeconds: number;
  onStart: () => void;
  onAdjust: (seconds: number) => void;
  onPause: () => void;
  onResume: () => void;
  onStop: () => void;
};

export default function FloatingWorkoutTimer({ timer, remainingSeconds, onStart, onAdjust, onPause, onResume, onStop }: Props) {
  const [expanded, setExpanded] = useState(false);
  const [keyboardVisible, setKeyboardVisible] = useState(Keyboard.isVisible());
  const insets = useSafeAreaInsets();
  useEffect(() => {
    const show = Keyboard.addListener("keyboardDidShow", () => setKeyboardVisible(true));
    const hide = Keyboard.addListener("keyboardDidHide", () => setKeyboardVisible(false));
    return () => { show.remove(); hide.remove(); };
  }, []);
  if (keyboardVisible) return null;
  const paused = timer?.endsAtMs === null;
  return (
    <View style={[styles.floating, { bottom: Math.max(insets.bottom, 16) }]}>
      {timer && expanded ? (
        <View style={styles.panel}>
          <View style={styles.row}>
            <MaterialCommunityIcons name="timer-outline" size={20} color={Colors.accent.primary} />
            <ThemedText style={styles.context}>{paused ? "PAUSED" : timer.kind === "rest" ? "RESTING" : "TIMER"}</ThemedText>
            <Pressable accessibilityRole="button" accessibilityLabel="Collapse workout timer" onPress={() => setExpanded(false)} hitSlop={12}>
              <MaterialIcons name="expand-more" size={24} color={Colors.icon} />
            </Pressable>
          </View>
          <ThemedText numberOfLines={2} style={styles.label}>{timer.label}</ThemedText>
          <ThemedText style={styles.time}>{formatRestDuration(remainingSeconds)}</ThemedText>
          <View style={styles.row}>
            <Pressable style={styles.action} accessibilityRole="button" accessibilityLabel="Subtract 15 seconds" onPress={() => onAdjust(-15)}>
              <ThemedText>−15s</ThemedText>
            </Pressable>
            <Pressable style={styles.action} accessibilityRole="button" accessibilityLabel="Add 15 seconds" onPress={() => onAdjust(15)}>
              <ThemedText>+15s</ThemedText>
            </Pressable>
          </View>
          <View style={styles.row}>
            <Pressable style={styles.action} accessibilityRole="button" accessibilityLabel={paused ? "Resume timer" : "Pause timer"} onPress={paused ? onResume : onPause}>
              <ThemedText style={styles.gold}>{paused ? "RESUME" : "PAUSE"}</ThemedText>
            </Pressable>
            <Pressable style={styles.action} accessibilityRole="button" accessibilityLabel="Stop timer" onPress={() => { setExpanded(false); onStop(); }}>
              <ThemedText>STOP</ThemedText>
            </Pressable>
          </View>
        </View>
      ) : (
        <Pressable style={styles.button} accessibilityRole="button"
          accessibilityLabel={timer ? "Expand workout timer" : "Start workout timer"}
          onPress={() => { if (timer) setExpanded(true); else { setExpanded(false); onStart(); } }}>
          <MaterialCommunityIcons name="timer-outline" size={24} color={Colors.accent.primary} />
          {timer && <ThemedText style={styles.gold}>{paused ? "Paused · " : ""}{formatRestDuration(remainingSeconds)}</ThemedText>}
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  floating: { position: "absolute", right: 16, maxWidth: "90%" },
  button: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 52, minWidth: 52,
    justifyContent: "center", paddingHorizontal: 16, borderRadius: 26, backgroundColor: Colors.background.secondary,
    borderWidth: 1, borderColor: Colors.accent.primary },
  panel: { width: 260, padding: 16, gap: 12, borderRadius: 20, backgroundColor: Colors.background.secondary,
    borderWidth: 1, borderColor: Colors.accent.primary },
  row: { flexDirection: "row", gap: 10, alignItems: "center" },
  context: { flex: 1, fontSize: 12, color: Colors.accent.primary },
  label: { fontSize: 12, color: Colors.icon },
  time: { fontSize: 36, lineHeight: 44, textAlign: "center", fontFamily: Typography.family.primary.bold },
  action: { flex: 1, paddingVertical: 12, alignItems: "center", borderRadius: 10, backgroundColor: Colors.input },
  gold: { color: Colors.accent.primary },
});
