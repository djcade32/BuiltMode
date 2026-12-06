import MetricsFormFields from "@/components/metrics/MetricsFormFields";
import { ThemedText } from "@/components/themed-text";
import { Border, Colors, Typography } from "@/constants/theme";
import { MetricsFormValues, toMetrics, toMetricsFormValues, useMetricsForm } from "@/hooks/user/useMetricsForm";
import { Metrics } from "@/packages/shared/src";
import { Feather, FontAwesome5 } from "@expo/vector-icons";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  TouchableOpacity,
  View,
} from "react-native";

type ChangeMetricsModalProps = {
  visible: boolean;
  currentMetrics: Metrics | null | undefined;
  isSubmitting: boolean;
  onClose: () => void;
  onSave: (metrics: Metrics) => Promise<unknown>;
};

const isSameMetrics = (a: Metrics | null | undefined, b: Metrics) =>
  !!a &&
  a.gender === b.gender &&
  a.height === b.height &&
  a.weight === b.weight &&
  a.bodyFatPercentage === b.bodyFatPercentage;

const ChangeMetricsModal = ({ visible, currentMetrics, isSubmitting, onClose, onSave }: ChangeMetricsModalProps) => {
  const { control, errors, handleSubmit, reset, values, isFormValid } = useMetricsForm(currentMetrics);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const hasChanged = isFormValid && !isSameMetrics(currentMetrics, toMetrics(values));
  const isSubmitDisabled = isSubmitting || !isFormValid || !hasChanged;

  // Start from the saved metrics every time the modal opens.
  useEffect(() => {
    if (!visible) return;
    reset(toMetricsFormValues(currentMetrics));
  }, [currentMetrics, visible, reset]);

  const handleClose = () => {
    if (isSubmitting) return;
    Keyboard.dismiss();
    setErrorMessage(null);
    onClose();
  };

  const handleSave = async (data: MetricsFormValues) => {
    if (isSubmitDisabled) return;

    try {
      Keyboard.dismiss();
      setErrorMessage(null);
      await onSave(toMetrics(data));
      setErrorMessage(null);
      onClose();
    } catch (error) {
      console.error("Unable to update metrics:", error);
      setErrorMessage("BuiltMode could not save your body metrics. Please try again.");
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent onRequestClose={handleClose}>
      <KeyboardAvoidingView style={styles.modalRoot} behavior={Platform.OS === "ios" ? "padding" : "height"}>
        <Pressable style={styles.modalBackdrop} onPress={handleClose} />

        <View style={styles.modalCard}>
          <View style={styles.modalHeader}>
            <View style={styles.headerCopy}>
              <ThemedText style={styles.modalTitle}>Body Metrics</ThemedText>
              <ThemedText style={styles.modalDescription}>Keep your starting point up to date.</ThemedText>
            </View>

            <TouchableOpacity
              style={styles.closeButton}
              onPress={handleClose}
              disabled={isSubmitting}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Close body metrics"
            >
              <Feather name="x" size={18} color={Colors.icon} />
            </TouchableOpacity>
          </View>

          <MetricsFormFields control={control} errors={errors} disabled={isSubmitting} />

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
              onPress={handleSubmit(handleSave)}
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
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

export default ChangeMetricsModal;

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
});
