import { useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, TouchableOpacity, View } from "react-native";
import type { Exercise } from "@/packages/shared/src/types/workout";
import { Border, Colors, Typography } from "@/constants/theme";
import { ThemedText } from "../themed-text";
import ThemedButton from "../ui/ThemedButton";

type Props = {
  firstExercise: Exercise;
  exercises: readonly Exercise[];
  onClose: () => void;
  onCreate: (partnerId: string, fillMissingSets: boolean) => void;
};

/** Mounted only while selecting a partner, so every opening starts with an empty selection. */
export default function CreateSupersetSheet({ firstExercise, exercises, onClose, onCreate }: Props) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const candidates = exercises.filter((exercise) => exercise.id !== firstExercise.id && !exercise.supersetId
    && Math.max(firstExercise.sets.length, exercise.sets.length) > 0);
  const selected = candidates.find((exercise) => exercise.id === selectedId);
  const missingCount = selected ? Math.abs(firstExercise.sets.length - selected.sets.length) : 0;
  const shorter = selected && selected.sets.length < firstExercise.sets.length ? selected : firstExercise;

  return <Modal visible transparent animationType="slide" presentationStyle="overFullScreen" onRequestClose={onClose}>
    <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Dismiss superset picker">
      <Pressable style={styles.sheet} onPress={(event) => event.stopPropagation()}>
        <View style={styles.header}>
          <ThemedText style={styles.title}>Create Superset</ThemedText>
          <TouchableOpacity onPress={onClose} accessibilityRole="button"><ThemedText>Cancel</ThemedText></TouchableOpacity>
        </View>
        <ThemedText style={styles.description}>Pair two exercises to perform back-to-back before resting.</ThemedText>
        <ThemedText style={styles.label}>FIRST EXERCISE</ThemedText>
        <ThemedText>{firstExercise.name} · {firstExercise.sets.length} sets</ThemedText>
        <ThemedText style={styles.label}>SELECT SECOND EXERCISE</ThemedText>
        <ScrollView style={styles.list} keyboardShouldPersistTaps="handled">
          {candidates.map((exercise) => <TouchableOpacity key={exercise.id}
            accessibilityRole="radio" accessibilityState={{ selected: selectedId === exercise.id }}
            accessibilityLabel={`Pair with ${exercise.name}`} onPress={() => setSelectedId(exercise.id)}
            style={[styles.option, selectedId === exercise.id && styles.selected]}>
            <ThemedText>{exercise.name}</ThemedText>
            <ThemedText style={styles.description}>{exercise.sets.length} sets · {exercise.metricType.replaceAll("_", " ")}</ThemedText>
          </TouchableOpacity>)}
          {!candidates.length && <ThemedText style={styles.description}>
            Add another ungrouped exercise to your workout first. At least one exercise needs a set.
          </ThemedText>}
        </ScrollView>
        {selected && <ThemedText style={styles.description}>
          {firstExercise.name} → {selected.name}. The second exercise moves immediately after the first.
        </ThemedText>}
        {missingCount > 0 && <ThemedText style={styles.description}>
          Add {missingCount} blank {missingCount === 1 ? "set" : "sets"} to {shorter.name} to match. Existing sets stay unchanged.
        </ThemedText>}
        <ThemedButton disabled={!selected} title={missingCount
          ? `ADD ${missingCount} ${missingCount === 1 ? "SET" : "SETS"} & CREATE SUPERSET` : "CREATE SUPERSET"}
          onPress={() => selected && onCreate(selected.id, missingCount > 0)} />
      </Pressable>
    </Pressable>
  </Modal>;
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.6)" },
  sheet: { maxHeight: "85%", padding: 24, paddingBottom: 40, gap: 14, backgroundColor: Colors.background.primary,
    borderTopLeftRadius: Border.radius.md, borderTopRightRadius: Border.radius.md },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  title: { fontSize: 20, fontFamily: Typography.family.primary.semibold },
  label: { color: Colors.accent.primary, fontSize: 12 },
  description: { color: Colors.icon, fontSize: 13, lineHeight: 20 },
  list: { flexGrow: 0 },
  option: { padding: 14, borderWidth: 1, borderColor: Colors.cardBorder, borderRadius: Border.radius.md, marginBottom: 8, gap: 4 },
  selected: { borderColor: Colors.accent.primary, backgroundColor: "rgba(198, 163, 74, 0.08)" },
});
