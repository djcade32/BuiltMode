import { ThemedText } from "@/components/themed-text";
import AppBottomSheet, { AppBottomSheetRef } from "@/components/ui/AppBottomSheet";
import Input from "@/components/ui/Input";
import { Border, Colors, Typography } from "@/constants/theme";
import { BottomSheetScrollView } from "@gorhom/bottom-sheet";
import React, { useRef, useState } from "react";
import { StyleSheet, TouchableOpacity, View } from "react-native";
import ThemedButton from "../ui/ThemedButton";

const QUICK_SUGGESTIONS = [
  "Push Day",
  "Pull Day",
  "Leg Day",
  "Conditioning",
  "Upper Body",
  "Lower Body",
];

type Props = {
  initialValue?: string;
  /** Called once the sheet has finished closing, after a save or a cancel. */
  onClose: () => void;
  onSave: (workoutName: string) => void;
  title?: string;
};

/** Mount only while open, so each opening starts from `initialValue`. */
const WorkoutNameSheet = ({ onClose, ...contentProps }: Props) => {
  const sheetRef = useRef<AppBottomSheetRef>(null);

  return (
    <AppBottomSheet ref={sheetRef} onClose={onClose}>
      <WorkoutNameContent {...contentProps} onDone={() => sheetRef.current?.dismiss()} />
    </AppBottomSheet>
  );
};

type ContentProps = Omit<Props, "onClose"> & { onDone: () => void };

/**
 * The name being typed lives here, inside the sheet, so the input gets each keystroke in
 * the same render. See "Controlled inputs" in AppBottomSheet.
 */
const WorkoutNameContent = ({
  initialValue = "",
  onSave,
  onDone,
  title = "Name Your Workout",
}: ContentProps) => {
  const [workoutName, setWorkoutName] = useState(initialValue);

  const trimmedWorkoutName = workoutName.trim();
  const isSaveDisabled = !trimmedWorkoutName;

  const handleSave = () => {
    if (isSaveDisabled) return;

    onSave(trimmedWorkoutName);
    onDone();
  };

  return (
    <BottomSheetScrollView
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={styles.container}
    >
      <View style={styles.header}>
        <View>
          <ThemedText style={styles.title}>{title}</ThemedText>
          <ThemedText style={styles.subtitle}>
            Optional, but helps you stay organized.
          </ThemedText>
        </View>

        <TouchableOpacity onPress={onDone} style={{ width: 50 }} hitSlop={10}>
          <ThemedText style={styles.closeText}>CLOSE</ThemedText>
        </TouchableOpacity>
      </View>

      <Input
        inBottomSheet
        placeholder="e.g. Push Day, Morning Run"
        placeholderTextColor={Colors.icon}
        value={workoutName}
        onChangeText={setWorkoutName}
        containerStyle={styles.inputContainer}
        autoFocus
        maxLength={60}
      />

      <View style={styles.quickSuggestionsSection}>
        <ThemedText style={styles.quickSuggestionsLabel}>QUICK SUGGESTIONS</ThemedText>

        <View style={styles.suggestionGrid}>
          {QUICK_SUGGESTIONS.map((suggestion) => {
            const isActive = trimmedWorkoutName === suggestion;

            return (
              <TouchableOpacity
                key={suggestion}
                style={[styles.suggestionButton, isActive && styles.suggestionButtonActive]}
                onPress={() => setWorkoutName(suggestion)}
              >
                <ThemedText
                  style={[styles.suggestionText, isActive && styles.suggestionTextActive]}
                >
                  {suggestion}
                </ThemedText>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      <View style={styles.footer}>
        <ThemedButton
          title="SAVE NAME"
          fontSize={Typography.size.sm}
          onPress={handleSave}
          disabled={isSaveDisabled}
        />

        <TouchableOpacity onPress={onDone} style={styles.skipButton} hitSlop={10}>
          <ThemedText style={styles.skipText}>CANCEL</ThemedText>
        </TouchableOpacity>
      </View>
    </BottomSheetScrollView>
  );
};

export default WorkoutNameSheet;

const styles = StyleSheet.create({
  container: {
    paddingTop: 6,
    paddingHorizontal: 20,
    paddingBottom: 28,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 28,
    gap: 16,
  },
  closeText: {
    color: Colors.accent.primary,
    fontSize: Typography.size.xs,
    textAlign: "right",
  },
  title: {
    fontSize: 20,
    lineHeight: 26,
    fontFamily: Typography.family.primary.bold,
    color: Colors.text.primary,
  },
  subtitle: {
    marginTop: 8,
    fontSize: 14,
    color: Colors.icon,
    fontFamily: Typography.family.primary.regular,
  },
  inputContainer: {
    marginBottom: 28,
  },
  quickSuggestionsSection: {
    marginBottom: 32,
  },
  quickSuggestionsLabel: {
    color: Colors.icon,
    fontSize: 12,
    fontFamily: Typography.family.primary.semibold,
    letterSpacing: 1.8,
    marginBottom: 14,
  },
  suggestionGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
  },
  suggestionButton: {
    width: "47%",
    minHeight: 52,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
    borderRadius: Border.radius.md,
    backgroundColor: Colors.background.secondary,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 12,
  },
  suggestionButtonActive: {
    borderColor: Colors.accent.primary,
  },
  suggestionText: {
    fontFamily: Typography.family.primary.semibold,
    color: Colors.text.primary,
    fontSize: 15,
  },
  suggestionTextActive: {
    color: Colors.accent.primary,
  },
  footer: {
    paddingTop: 12,
  },
  saveButton: {
    minHeight: 62,
    borderRadius: 16,
    backgroundColor: Colors.accent.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  saveButtonDisabled: {
    opacity: 0.35,
  },
  saveButtonText: {
    fontFamily: Typography.family.primary.bold,
    fontSize: 18,
    letterSpacing: 0.8,
    color: Colors.background.primary,
  },
  saveButtonTextDisabled: {
    color: Colors.text.primary,
  },
  skipButton: {
    alignSelf: "center",
    marginTop: 22,
  },
  skipText: {
    color: Colors.icon,
    fontSize: 15,
    fontFamily: Typography.family.primary.semibold,
    letterSpacing: 1,
  },
});
