import { MaterialIcons } from "@expo/vector-icons";
import { useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, TouchableOpacity, View } from "react-native";
import type { Exercise } from "@/packages/shared/src/types/workout";
import { Border, Colors, Typography } from "@/constants/theme";
import { ThemedText } from "../themed-text";
import ThemedButton from "../ui/ThemedButton";

type Props = {
  firstExercise: Exercise;
  exercises: readonly Exercise[];
  emptyMessage?: string;
  onClose: () => void;
  onCreate: (partnerId: string, fillMissingSets: boolean) => void;
};

/** Mounted only while selecting a partner, so every opening starts with an empty selection. */
export default function CreateSupersetSheet({ firstExercise, exercises, onClose, onCreate,
  emptyMessage = "Add another ungrouped exercise to your workout first. At least one exercise needs a set." }: Props) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const candidates = exercises.filter((exercise) => exercise.id !== firstExercise.id && !exercise.supersetId
    && Math.max(firstExercise.sets.length, exercise.sets.length) > 0);
  const selected = candidates.find((exercise) => exercise.id === selectedId);
  const missingCount = selected ? Math.abs(firstExercise.sets.length - selected.sets.length) : 0;
  const shorter = selected && selected.sets.length < firstExercise.sets.length ? selected : firstExercise;

  return (
    <Modal visible transparent animationType="slide" presentationStyle="overFullScreen" onRequestClose={onClose}>
      <View style={styles.modalRoot}>
        <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Dismiss superset picker" />
        <View style={styles.sheet}>
          <View style={styles.handle} />
          <View style={styles.header}>
            <View style={styles.headerSide} />
            <ThemedText type="defaultSemiBold" style={styles.title}>CREATE SUPERSET</ThemedText>
            <TouchableOpacity onPress={onClose} accessibilityRole="button" style={styles.headerSide} hitSlop={10}>
              <ThemedText style={styles.closeText}>CLOSE</ThemedText>
            </TouchableOpacity>
          </View>
          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            <ThemedText style={styles.description}>Pair two exercises to perform back-to-back before resting.</ThemedText>
            <View style={styles.contextCard}>
              <View style={styles.contextIcon}><MaterialIcons name="link" size={18} color={Colors.accent.primary} /></View>
              <View style={styles.optionCopy}>
                <ThemedText style={styles.label}>FIRST EXERCISE</ThemedText>
                <ThemedText style={styles.exerciseName}>{firstExercise.name}</ThemedText>
                <ThemedText style={styles.description}>{firstExercise.sets.length} sets</ThemedText>
              </View>
            </View>
            <ThemedText style={styles.label}>SELECT SECOND EXERCISE</ThemedText>
            <View style={styles.options}>
              {candidates.map((exercise) => {
                const isSelected = selectedId === exercise.id;
                return (
                  <TouchableOpacity key={exercise.id} accessibilityRole="radio"
                    accessibilityState={{ selected: isSelected }} accessibilityLabel={`Pair with ${exercise.name}`}
                    onPress={() => setSelectedId(exercise.id)} activeOpacity={0.85}
                    style={[styles.option, isSelected && styles.selected]}>
                    <View style={styles.optionCopy}>
                      <ThemedText style={[styles.exerciseName, isSelected && styles.selectedName]}>{exercise.name}</ThemedText>
                      <ThemedText style={styles.description}>{exercise.sets.length} sets · {exercise.metricType.replaceAll("_", " ")}</ThemedText>
                    </View>
                    <View style={[styles.radioOuter, isSelected && styles.radioSelected]}>
                      {isSelected && <View style={styles.radioInner} />}
                    </View>
                  </TouchableOpacity>
                );
              })}
              {!candidates.length && <ThemedText style={styles.description}>{emptyMessage}</ThemedText>}
            </View>
            {selected && <ThemedText style={styles.description}>
              {firstExercise.name} → {selected.name}. The second exercise moves immediately after the first.
            </ThemedText>}
            {missingCount > 0 && <ThemedText style={styles.description}>
              Add {missingCount} blank {missingCount === 1 ? "set" : "sets"} to {shorter.name} to match. Existing sets stay unchanged.
            </ThemedText>}
            <ThemedButton disabled={!selected} title={missingCount
              ? `ADD ${missingCount} ${missingCount === 1 ? "SET" : "SETS"} & CREATE SUPERSET` : "CREATE SUPERSET"}
              onPress={() => selected && onCreate(selected.id, missingCount > 0)} />
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  modalRoot: { flex: 1, justifyContent: "flex-end" },
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: "rgba(0,0,0,0.45)" },
  sheet: {
    maxHeight: "88%", backgroundColor: Colors.background.primary,
    borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingTop: 12, paddingHorizontal: 20,
    borderTopWidth: 1, borderColor: Colors.inputBorder,
  },
  handle: { width: 42, height: 4, borderRadius: 999, backgroundColor: Colors.inputBorder, alignSelf: "center", marginBottom: 18 },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 16 },
  headerSide: { width: 50 },
  title: { textAlign: "center", flex: 1 },
  closeText: { color: Colors.accent.primary, fontSize: Typography.size.xs, textAlign: "right" },
  content: { paddingBottom: 28, gap: 16 },
  label: { color: Colors.accent.primary, fontSize: 12, fontFamily: Typography.family.primary.semibold },
  description: { color: Colors.icon, fontSize: 13, lineHeight: 20 },
  contextCard: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14,
    backgroundColor: Colors.background.secondary, borderWidth: 1, borderColor: Colors.cardBorder, borderRadius: Border.radius.md },
  contextIcon: { width: 32, height: 32, borderRadius: 16, backgroundColor: "rgba(198, 163, 74, 0.12)", alignItems: "center", justifyContent: "center" },
  options: { gap: 10 },
  option: { padding: 14, borderWidth: 1, borderColor: Colors.cardBorder, borderRadius: Border.radius.md,
    backgroundColor: Colors.background.secondary, flexDirection: "row", alignItems: "center", gap: 12 },
  optionCopy: { flex: 1, gap: 4 },
  exerciseName: { fontFamily: Typography.family.primary.semibold, fontSize: 14 },
  selectedName: { color: Colors.accent.primary },
  selected: { borderColor: Colors.accent.primary, backgroundColor: "rgba(198, 163, 74, 0.08)" },
  radioOuter: { width: 20, height: 20, borderRadius: 10, borderWidth: 1, borderColor: Colors.icon, alignItems: "center", justifyContent: "center" },
  radioSelected: { borderColor: Colors.accent.primary },
  radioInner: { width: 10, height: 10, borderRadius: 5, backgroundColor: Colors.accent.primary },
});
