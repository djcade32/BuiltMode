import { ThemedText } from "@/components/themed-text";
import { Colors } from "@/constants/theme";
import { useIsFocused } from "expo-router/react-navigation";
import { Pressable, StyleSheet } from "react-native";
import { KeyboardController, KeyboardStickyView } from "react-native-keyboard-controller";

// Scrollable clearance for the floating button; never keyboard-avoidance padding.
export const WORKOUT_KEYBOARD_TOOLBAR_SPACE = 64;

export default function WorkoutKeyboardToolbar({ bottomOffset = 0 }: { bottomOffset?: number }) {
  const isFocused = useIsFocused();
  if (!isFocused) return null;

  return (
    <KeyboardStickyView
      testID="workout-keyboard-floating-button"
      style={styles.floating}
      pointerEvents="box-none"
      offset={{ opened: bottomOffset - 8, closed: bottomOffset + WORKOUT_KEYBOARD_TOOLBAR_SPACE }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Dismiss keyboard"
        onPress={() => {
          void KeyboardController.dismiss();
        }}
        style={styles.button}
      >
        <ThemedText style={styles.label}>Done</ThemedText>
      </Pressable>
    </KeyboardStickyView>
  );
}

const styles = StyleSheet.create({
  floating: { position: "absolute", right: 16, bottom: 0, height: 42, backgroundColor: "transparent" },
  button: {
    minWidth: 72,
    minHeight: 42,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 18,
    backgroundColor: Colors.background.secondary,
    borderColor: Colors.cardBorder,
    borderWidth: 1,
    borderRadius: 21,
  },
  label: { color: Colors.accent.primary, fontWeight: "600" },
});
