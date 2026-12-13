import { Border, Colors, Typography } from "@/constants/theme";
import { FontAwesome5 } from "@expo/vector-icons";
import { BottomSheetScrollView, BottomSheetTextInput } from "@gorhom/bottom-sheet";
import { useRef, useState } from "react";
import { Platform, StyleSheet, TouchableOpacity, View } from "react-native";
import { ThemedText } from "../themed-text";
import AppBottomSheet, { AppBottomSheetRef } from "../ui/AppBottomSheet";
import ThemedButton from "../ui/ThemedButton";

type WorkoutNoteSheetProps = {
  workoutName: string;
  initialValue?: string;
  /** Called once the sheet has finished closing, after a save, clear or cancel. */
  onClose: () => void;
  onSave: (note: string) => void;
};

/** Mount only while open, so each opening starts from `initialValue`. */
const WorkoutNoteSheet = ({ onClose, ...contentProps }: WorkoutNoteSheetProps) => {
  const sheetRef = useRef<AppBottomSheetRef>(null);

  return (
    <AppBottomSheet ref={sheetRef} onClose={onClose}>
      <WorkoutNoteContent {...contentProps} onDone={() => sheetRef.current?.dismiss()} />
    </AppBottomSheet>
  );
};

type ContentProps = Omit<WorkoutNoteSheetProps, "onClose"> & { onDone: () => void };

/**
 * The note being typed lives here, inside the sheet, so the input gets each keystroke in
 * the same render. See "Controlled inputs" in AppBottomSheet.
 */
const WorkoutNoteContent = ({ workoutName, initialValue = "", onSave, onDone }: ContentProps) => {
  const [draftNote, setDraftNote] = useState(initialValue);

  const hasExistingNote = Boolean(initialValue.trim());

  const handleSave = () => {
    onSave(draftNote.trim());
    onDone();
  };

  const handleClear = () => {
    onSave("");
    onDone();
  };

  return (
    <BottomSheetScrollView
      contentContainerStyle={styles.sheetScrollContent}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.sheetHeader}>
        <View style={{ width: 50 }} />

        <ThemedText type="defaultSemiBold" style={styles.sheetHeaderTitle}>
          {hasExistingNote ? "EDIT NOTE" : "ADD NOTE"}
        </ThemedText>

        <TouchableOpacity onPress={onDone} style={{ width: 50 }}>
          <ThemedText style={styles.closeText}>CLOSE</ThemedText>
        </TouchableOpacity>
      </View>

      <View style={styles.workoutContextCard}>
        <View style={styles.workoutContextIcon}>
          <FontAwesome5 name="clipboard-list" size={12} color={Colors.accent.primary} />
        </View>

        <View style={{ flex: 1 }}>
          <ThemedText style={styles.workoutContextLabel}>WORKOUT</ThemedText>
          <ThemedText style={styles.workoutContextName} numberOfLines={1}>
            {workoutName}
          </ThemedText>
        </View>
      </View>

      <View style={styles.noteInputSection}>
        <ThemedText style={styles.noteSectionSubtitle}>WORKOUT NOTE</ThemedText>

        {/* BottomSheetTextInput moves the sheet above the keyboard while it's focused. */}
        <BottomSheetTextInput
          autoFocus={Platform.OS === "ios"}
          value={draftNote}
          onChangeText={setDraftNote}
          placeholder="Add the goal for this session, warm-up reminders, pacing notes, or anything you want to remember."
          placeholderTextColor={Colors.icon}
          multiline
          textAlignVertical="top"
          style={styles.notesInput}
        />
      </View>

      <View style={styles.sheetActions}>
        {hasExistingNote ? (
          <TouchableOpacity activeOpacity={0.85} style={styles.clearNoteButton} onPress={handleClear}>
            <ThemedText style={styles.clearNoteButtonText}>CLEAR</ThemedText>
          </TouchableOpacity>
        ) : null}

        <View style={{ flex: 1 }}>
          <ThemedButton title="SAVE NOTE" onPress={handleSave} />
        </View>
      </View>
    </BottomSheetScrollView>
  );
};

export default WorkoutNoteSheet;

const styles = StyleSheet.create({
  sheetHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 16,
  },

  sheetHeaderTitle: {
    textAlign: "center",
  },

  closeText: {
    color: Colors.accent.primary,
    fontSize: Typography.size.xs,
    textAlign: "right",
  },

  sheetScrollContent: {
    paddingTop: 6,
    paddingHorizontal: 20,
    paddingBottom: 24,
  },

  workoutContextCard: {
    minHeight: 62,
    paddingVertical: 14,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
    borderRadius: Border.radius.md,
    backgroundColor: Colors.background.secondary,
    marginBottom: 18,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },

  workoutContextIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "rgba(198, 163, 74, 0.12)",
    alignItems: "center",
    justifyContent: "center",
  },

  workoutContextLabel: {
    color: Colors.icon,
    fontSize: 10,
    fontFamily: Typography.family.primary.semibold,
    letterSpacing: 1.5,
    marginBottom: 3,
  },

  workoutContextName: {
    fontFamily: Typography.family.primary.bold,
    fontSize: 14,
  },

  noteInputSection: {
    marginBottom: 18,
  },

  noteSectionSubtitle: {
    color: Colors.icon,
    fontSize: 12,
    fontFamily: Typography.family.primary.semibold,
    letterSpacing: 1.8,
    marginBottom: 12,
  },

  notesInput: {
    minHeight: 170,
    maxHeight: 240,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
    borderRadius: Border.radius.md,
    backgroundColor: Colors.background.secondary,
    paddingVertical: 14,
    paddingHorizontal: 14,
    color: "#FFFFFF",
    fontFamily: Typography.family.primary.medium,
    fontSize: 14,
    lineHeight: 21,
  },

  sheetActions: {
    flexDirection: "row",
    gap: 12,
    paddingTop: 2,
    paddingBottom: 10,
  },

  clearNoteButton: {
    minWidth: 92,
    minHeight: 52,
    paddingHorizontal: 18,
    borderRadius: Border.radius.md,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
    backgroundColor: Colors.background.secondary,
    alignItems: "center",
    justifyContent: "center",
  },

  clearNoteButtonText: {
    color: Colors.gray,
    fontFamily: Typography.family.primary.bold,
    fontSize: 13,
    letterSpacing: 1.2,
  },
});
