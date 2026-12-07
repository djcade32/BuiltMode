import { ThemedText } from "@/components/themed-text";
import ThemedButton from "@/components/ui/ThemedButton";
import { Border, Colors, Typography } from "@/constants/theme";
import type { WorkoutGroup } from "@/lib/utils/workoutGroups";
import { MaterialIcons } from "@expo/vector-icons";
import { useState } from "react";
import { Modal, Pressable, StyleSheet, View } from "react-native";
import DraggableFlatList from "react-native-draggable-flatlist";
import { GestureHandlerRootView, Pressable as GesturePressable } from "react-native-gesture-handler";
import { useSafeAreaInsets } from "react-native-safe-area-context";

type Props = {
  groups: WorkoutGroup[];
  onClose: () => void;
  onSave: (groups: WorkoutGroup[]) => void;
};

/** Mount only while open so each session starts from the builder's current order. */
export default function ReorderExercisesSheet({ groups, onClose, onSave }: Props) {
  const [draftGroups, setDraftGroups] = useState(groups);
  const [isDragging, setIsDragging] = useState(false);
  const insets = useSafeAreaInsets();

  return (
    <Modal transparent animationType="slide" presentationStyle="overFullScreen" onRequestClose={onClose}>
      <GestureHandlerRootView style={styles.root}>
        <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Dismiss reorder exercises" />
        <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 20) }]}>
          <View style={styles.handle} />
          <View style={styles.header}>
            <ThemedText type="defaultSemiBold">REORDER EXERCISES</ThemedText>
            <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Cancel reordering" hitSlop={10}>
              <ThemedText style={styles.cancel}>CANCEL</ThemedText>
            </Pressable>
          </View>
          <ThemedText style={styles.hint}>Hold a handle and drag. Supersets move together.</ThemedText>
          <DraggableFlatList
            data={draftGroups}
            keyExtractor={(group) => group.id}
            containerStyle={styles.list}
            contentContainerStyle={styles.listContent}
            onDragBegin={() => setIsDragging(true)}
            onDragEnd={({ data }) => {
              setDraftGroups(data);
              setIsDragging(false);
            }}
            renderItem={({ item, drag, isActive }) => (
              <View style={[styles.row, isActive && styles.activeRow]}>
                <View style={styles.names}>
                  {item.kind === "superset" && <ThemedText style={styles.superset}>SUPERSET</ThemedText>}
                  {item.exercises.map((exercise) => (
                    <ThemedText key={exercise.id} style={styles.name}>{exercise.name}</ThemedText>
                  ))}
                </View>
                <GesturePressable
                  onLongPress={drag}
                  disabled={isActive}
                  accessibilityRole="button"
                  accessibilityLabel={`Move ${item.exercises.map((exercise) => exercise.name).join(" and ")}`}
                  accessibilityHint="Hold and drag to reorder"
                  style={styles.dragHandle}
                >
                  <MaterialIcons name="drag-handle" size={28} color={Colors.icon} />
                </GesturePressable>
              </View>
            )}
          />
          <ThemedButton title="DONE" disabled={isDragging} onPress={() => onSave(draftGroups)} />
        </View>
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: "flex-end" },
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: "rgba(0,0,0,0.45)" },
  sheet: {
    height: "85%",
    backgroundColor: Colors.background.primary,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 12,
    borderWidth: 1,
    borderColor: Colors.inputBorder,
  },
  handle: { width: 42, height: 4, borderRadius: 2, backgroundColor: Colors.inputBorder, alignSelf: "center", marginBottom: 20 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  cancel: { color: Colors.accent.primary, fontSize: Typography.size.xs },
  hint: { color: Colors.icon, fontSize: 13, marginTop: 12, marginBottom: 16 },
  list: { flex: 1, marginBottom: 16 },
  listContent: { gap: 8, paddingBottom: 8 },
  row: { flexDirection: "row", alignItems: "center", minHeight: 72, paddingLeft: 16, paddingVertical: 12, backgroundColor: Colors.background.secondary, borderRadius: Border.radius.md, borderWidth: 1, borderColor: Colors.cardBorder },
  activeRow: { borderColor: Colors.accent.primary },
  names: { flex: 1, gap: 6 },
  name: { fontSize: 15, fontFamily: Typography.family.primary.medium },
  superset: { color: Colors.accent.primary, fontSize: 11, fontFamily: Typography.family.primary.semibold },
  dragHandle: { width: 56, minHeight: 48, alignItems: "center", justifyContent: "center" },
});
