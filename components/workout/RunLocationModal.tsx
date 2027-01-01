import { ThemedText } from "@/components/themed-text";
import ThemedButton from "@/components/ui/ThemedButton";
import { Border, Colors, Typography } from "@/constants/theme";
import { Ionicons } from "@expo/vector-icons";
import { Modal, StyleSheet, View } from "react-native";

type Props = {
  onContinue: () => void;
  /** Android's back button. */
  onCancel: () => void;
};

/** Explains why runs use location, right before the phone asks for it. Mount only while open. */
const RunLocationModal = ({ onContinue, onCancel }: Props) => (
  <Modal visible transparent animationType="fade" onRequestClose={onCancel}>
    <View style={styles.backdrop} accessibilityViewIsModal>
      <View style={styles.card}>
        <Ionicons name="location-outline" size={36} color={Colors.accent.primary} />
        <ThemedText style={styles.title}>Measure your distance</ThemedText>
        <ThemedText style={styles.copy}>
          BuiltMode uses your location during a run to measure your distance and pace, even with your phone locked. Your
          route isn’t saved.
        </ThemedText>
        <ThemedText style={styles.copy}>Without it, your run is still timed.</ThemedText>
        <ThemedButton title="CONTINUE" onPress={onContinue} style={styles.button} />
      </View>
    </View>
  </Modal>
);

export default RunLocationModal;

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: "center",
    padding: 24,
    backgroundColor: "rgba(0, 0, 0, 0.8)",
  },
  card: {
    alignItems: "center",
    gap: 16,
    padding: 24,
    backgroundColor: Colors.background.secondary,
    borderColor: Colors.cardBorder,
    borderRadius: Border.radius.md,
    borderWidth: 1,
  },
  title: {
    fontFamily: Typography.family.primary.bold,
    fontSize: 20,
    textAlign: "center",
  },
  copy: {
    color: Colors.text.secondary,
    fontSize: 14,
    lineHeight: 22,
    textAlign: "center",
  },
  button: {
    alignSelf: "stretch",
  },
});
