import { ThemedText } from "@/components/themed-text";
import BirthdayPicker from "@/components/ui/BirthdayPicker";
import { Border, Colors, Typography } from "@/constants/theme";
import { getAge, MINIMUM_AGE } from "@/packages/shared/src/utils/birthday";
import { Feather, FontAwesome5 } from "@expo/vector-icons";
import dayjs from "dayjs";
import { useState } from "react";
import { ActivityIndicator, Modal, Pressable, StyleSheet, TouchableOpacity, View } from "react-native";

type ChangeBirthdayModalProps = {
  currentBirthday: string | undefined;
  isSubmitting: boolean;
  onClose: () => void;
  /** Receives null when the user removes their birthday. */
  onSave: (birthday: string | null) => Promise<unknown>;
};

/** Render only while open, so it always starts from the saved birthday. */
const ChangeBirthdayModal = ({
  currentBirthday,
  isSubmitting,
  onClose,
  onSave,
}: ChangeBirthdayModalProps) => {
  const [birthday, setBirthday] = useState(currentBirthday);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const isSubmitDisabled = isSubmitting || !birthday || birthday === currentBirthday;

  const handleClose = () => {
    if (!isSubmitting) onClose();
  };

  const save = async (newBirthday: string | null) => {
    try {
      setErrorMessage(null);
      await onSave(newBirthday);
      onClose();
    } catch (error) {
      console.error("Unable to update birthday:", error);
      setErrorMessage("BuiltMode could not save your birthday. Please try again.");
    }
  };

  const handleSavePressed = () => {
    if (!birthday) return;
    if (getAge(birthday, dayjs().format("YYYY-MM-DD")) < MINIMUM_AGE) {
      setErrorMessage(`You must be ${MINIMUM_AGE} or older to use BuiltMode.`);
      return;
    }
    void save(birthday);
  };

  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent onRequestClose={handleClose}>
      <View style={styles.modalRoot}>
        <Pressable style={styles.modalBackdrop} onPress={handleClose} />

        <View style={styles.modalCard}>
          <View style={styles.modalHeader}>
            <View style={styles.headerCopy}>
              <ThemedText style={styles.modalTitle}>Birthday</ThemedText>
              <ThemedText style={styles.modalDescription}>Only you can see this.</ThemedText>
            </View>

            <TouchableOpacity
              style={styles.closeButton}
              onPress={handleClose}
              disabled={isSubmitting}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Close birthday"
            >
              <Feather name="x" size={18} color={Colors.icon} />
            </TouchableOpacity>
          </View>

          <BirthdayPicker value={birthday} onChange={setBirthday} />

          {errorMessage ? (
            <View style={styles.errorContainer}>
              <FontAwesome5 name="exclamation-circle" size={12} color={Colors.error} />
              <ThemedText style={styles.errorText}>{errorMessage}</ThemedText>
            </View>
          ) : null}

          <View style={styles.modalActions}>
            <TouchableOpacity
              style={styles.cancelButton}
              onPress={handleClose}
              disabled={isSubmitting}
              activeOpacity={0.8}
            >
              <ThemedText style={styles.cancelButtonText}>Cancel</ThemedText>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.submitButton, isSubmitDisabled && styles.submitButtonDisabled]}
              onPress={handleSavePressed}
              disabled={isSubmitDisabled}
              activeOpacity={0.8}
            >
              {isSubmitting ? (
                <ActivityIndicator size="small" color={Colors.background.primary} />
              ) : (
                <ThemedText style={styles.submitButtonText}>Save</ThemedText>
              )}
            </TouchableOpacity>
          </View>

          {currentBirthday && (
            <TouchableOpacity
              onPress={() => void save(null)}
              disabled={isSubmitting}
              hitSlop={8}
              accessibilityRole="button"
            >
              <ThemedText style={styles.removeText}>Remove Birthday</ThemedText>
            </TouchableOpacity>
          )}
        </View>
      </View>
    </Modal>
  );
};

export default ChangeBirthdayModal;

const styles = StyleSheet.create({
  modalRoot: {
    flex: 1,
    justifyContent: "center",
    paddingHorizontal: 24,
  },
  modalBackdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "#000000B3",
  },
  modalCard: {
    backgroundColor: Colors.background.primary,
    borderColor: Colors.cardBorder,
    borderWidth: 1,
    borderRadius: Border.radius.md,
    padding: 20,
    gap: 18,
  },
  modalHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
  },
  headerCopy: {
    flex: 1,
    gap: 5,
  },
  modalTitle: {
    fontFamily: Typography.family.primary.bold,
    fontSize: 18,
  },
  modalDescription: {
    fontFamily: Typography.family.primary.regular,
    fontSize: 12,
    lineHeight: 18,
    color: Colors.text.secondary,
  },
  closeButton: {
    width: 32,
    height: 32,
    borderRadius: Border.radius.sm,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
    backgroundColor: Colors.background.secondary,
    alignItems: "center",
    justifyContent: "center",
  },
  errorContainer: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 7,
    borderWidth: 1,
    borderColor: Colors.error,
    borderRadius: Border.radius.sm,
    padding: 10,
    backgroundColor: "#FF453A14",
  },
  errorText: {
    flex: 1,
    fontFamily: Typography.family.primary.regular,
    fontSize: 11,
    lineHeight: 16,
    color: Colors.error,
  },
  modalActions: {
    flexDirection: "row",
    gap: 10,
  },
  cancelButton: {
    minHeight: 46,
    flex: 1,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
    borderRadius: Border.radius.md,
    backgroundColor: Colors.background.secondary,
    alignItems: "center",
    justifyContent: "center",
  },
  cancelButtonText: {
    fontFamily: Typography.family.primary.semibold,
    fontSize: 12,
    color: Colors.text.secondary,
  },
  submitButton: {
    minHeight: 46,
    flex: 1.5,
    borderRadius: Border.radius.md,
    backgroundColor: Colors.accent.primary,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 12,
  },
  submitButtonDisabled: {
    opacity: 0.4,
  },
  submitButtonText: {
    fontFamily: Typography.family.primary.bold,
    fontSize: 12,
    color: Colors.background.primary,
  },
  removeText: {
    fontFamily: Typography.family.primary.medium,
    fontSize: 12,
    color: Colors.error,
    textAlign: "center",
  },
});
