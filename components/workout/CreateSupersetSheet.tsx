import { MaterialIcons } from "@expo/vector-icons";
import { useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, TouchableOpacity, View } from "react-native";
import type { Exercise } from "@/packages/shared/src/types/workout";
import { Border, Colors, Typography } from "@/constants/theme";
import { ThemedText } from "../themed-text";
import ThemedButton from "../ui/ThemedButton";

type Props = {
  /** The exercise starting a new superset, or every member of the superset being added to. */
  members: readonly Exercise[];
  exercises: readonly Exercise[];
  emptyMessage?: string;
  onClose: () => void;
  onConfirm: (exerciseIds: string[], fillMissingSets: boolean) => void;
};

const formatSets = (count: number) => `${count} ${count === 1 ? "set" : "sets"}`;

/** Mounted only while selecting exercises, so every opening starts with an empty selection. */
export default function CreateSupersetSheet({ members, exercises, onClose, onConfirm,
  emptyMessage = "Add another ungrouped exercise to your workout first. At least one exercise needs a set." }: Props) {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const isAdding = members.length > 1;
  const memberSetCount = members[0].sets.length;
  const candidates = exercises.filter((exercise) => exercise.id !== members[0].id && !exercise.supersetId
    && Math.max(memberSetCount, exercise.sets.length) > 0);
  // Keeps the order they were tapped in, which is the order they will be performed in.
  const selected = selectedIds.flatMap((id) => candidates.find((exercise) => exercise.id === id) ?? []);

  const supersetExercises = [...members, ...selected];
  const roundCount = Math.max(...supersetExercises.map((exercise) => exercise.sets.length));
  const shorterExercises = supersetExercises.filter((exercise) => exercise.sets.length < roundCount);
  const missingCount = shorterExercises.reduce((total, exercise) => total + roundCount - exercise.sets.length, 0);

  const toggle = (id: string) => setSelectedIds((current) =>
    current.includes(id) ? current.filter((selectedId) => selectedId !== id) : [...current, id]);

  const action = isAdding ? "ADD TO SUPERSET" : "CREATE SUPERSET";

  return (
    <Modal visible transparent animationType="slide" presentationStyle="overFullScreen" onRequestClose={onClose}>
      <View style={styles.modalRoot}>
        <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Dismiss superset picker" />
        <View style={styles.sheet}>
          <View style={styles.handle} />
          <View style={styles.header}>
            <View style={styles.headerSide} />
            <ThemedText type="defaultSemiBold" style={styles.title}>{action}</ThemedText>
            <TouchableOpacity onPress={onClose} accessibilityRole="button" style={styles.headerSide} hitSlop={10}>
              <ThemedText style={styles.closeText}>CLOSE</ThemedText>
            </TouchableOpacity>
          </View>
          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            <ThemedText style={styles.description}>
              Choose exercises to perform back-to-back before resting, in the order you want to do them.
            </ThemedText>
            <View style={styles.contextCard}>
              <View style={styles.contextIcon}><MaterialIcons name="link" size={18} color={Colors.accent.primary} /></View>
              <View style={styles.optionCopy}>
                <ThemedText style={styles.label}>{isAdding ? "IN THIS SUPERSET" : "FIRST EXERCISE"}</ThemedText>
                {members.map((member) => (
                  <ThemedText key={member.id} style={styles.exerciseName}>{member.name}</ThemedText>
                ))}
                <ThemedText style={styles.description}>{formatSets(memberSetCount)}{isAdding ? " each" : ""}</ThemedText>
              </View>
            </View>
            <ThemedText style={styles.label}>{isAdding ? "SELECT EXERCISES TO ADD" : "SELECT OTHER EXERCISES"}</ThemedText>
            <View style={styles.options}>
              {candidates.map((exercise) => {
                const selectedIndex = selected.findIndex((item) => item.id === exercise.id);
                const isSelected = selectedIndex >= 0;
                return (
                  <TouchableOpacity key={exercise.id} accessibilityRole="checkbox"
                    accessibilityState={{ checked: isSelected }} accessibilityLabel={`Add ${exercise.name} to superset`}
                    onPress={() => toggle(exercise.id)} activeOpacity={0.85}
                    style={[styles.option, isSelected && styles.selected]}>
                    <View style={styles.optionCopy}>
                      <ThemedText style={[styles.exerciseName, isSelected && styles.selectedName]}>{exercise.name}</ThemedText>
                      <ThemedText style={styles.description}>{formatSets(exercise.sets.length)} · {exercise.metricType.replaceAll("_", " ")}</ThemedText>
                    </View>
                    <View style={[styles.order, isSelected && styles.orderSelected]}>
                      {isSelected && <ThemedText style={styles.orderText}>{members.length + selectedIndex + 1}</ThemedText>}
                    </View>
                  </TouchableOpacity>
                );
              })}
              {!candidates.length && <ThemedText style={styles.description}>{emptyMessage}</ThemedText>}
            </View>
            {selected.length > 0 && <ThemedText style={styles.description}>
              {supersetExercises.map((exercise) => exercise.name).join(" → ")}
            </ThemedText>}
            {missingCount > 0 && <ThemedText style={styles.description}>
              Blank sets will be added to {shorterExercises.map((exercise) => exercise.name).join(", ")} to
              match {formatSets(roundCount)}. Existing sets stay unchanged.
            </ThemedText>}
            <ThemedButton disabled={!selected.length}
              title={missingCount ? `ADD ${formatSets(missingCount).toUpperCase()} & ${action}` : action}
              onPress={() => selected.length > 0 && onConfirm(selected.map((exercise) => exercise.id), missingCount > 0)} />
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
    // Fixed height, so the list doesn't move under the user's finger as details appear below it.
    height: "88%", backgroundColor: Colors.background.primary,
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
  order: { width: 24, height: 24, borderRadius: 12, borderWidth: 1, borderColor: Colors.icon, alignItems: "center", justifyContent: "center" },
  orderSelected: { borderColor: Colors.accent.primary },
  orderText: { color: Colors.accent.primary, fontSize: 12, lineHeight: 16 },
});
