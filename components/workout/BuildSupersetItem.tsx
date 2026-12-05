import { Border, Colors, Typography } from "@/constants/theme";
import { BUILD_TOUR_TARGETS } from "@/lib/tours/buildWorkoutTours";
import { FontAwesome6, MaterialIcons } from "@expo/vector-icons";
import { TourTarget } from "@wrack/react-native-tour-guide";
import { ReactNode } from "react";
import { StyleSheet, TouchableOpacity, View } from "react-native";
import { Pressable } from "react-native-gesture-handler";
import { ThemedText } from "../themed-text";
import DropdownMenu from "../ui/DropdownMenu";

type Props = {
  label: string;
  rounds: number;
  children: ReactNode;
  isTourTarget?: boolean;
  onDrag: () => void;
  onAddRound: () => void;
  onRemoveRound: () => void;
  onSeparate: () => void;
  onDelete: () => void;
};

export default function BuildSupersetItem({
  label,
  rounds,
  children,
  isTourTarget,
  onDrag,
  onAddRound,
  onRemoveRound,
  onSeparate,
  onDelete,
}: Props) {
  const dragHandle = (
    <Pressable onLongPress={onDrag} accessibilityLabel={`Move Superset ${label}`} accessibilityRole="button">
      <MaterialIcons name="drag-handle" size={24} color={Colors.accent.primary} />
    </Pressable>
  );
  const addRound = (
    <TouchableOpacity onPress={onAddRound} accessibilityRole="button" style={styles.addRound}>
      <ThemedText style={styles.label}>ADD ROUND</ThemedText>
    </TouchableOpacity>
  );
  return (
    <View style={styles.container}>
      <View style={styles.header}>
        {isTourTarget ? <TourTarget id={BUILD_TOUR_TARGETS.dragHandle}>{dragHandle}</TourTarget> : dragHandle}
        <View style={styles.title}>
          <ThemedText style={styles.label}>SUPERSET {label}</ThemedText>
          <ThemedText style={styles.subtitle}>
            2 exercises · {rounds} {rounds === 1 ? "round" : "rounds"}
          </ThemedText>
        </View>
        <DropdownMenu
          options={[
            {
              text: "Remove Last Round",
              onSelect: onRemoveRound,
              disabled: rounds <= 1,
              icon: <MaterialIcons name="remove" size={14} color={Colors.icon} />,
            },
            {
              text: "Separate Exercises",
              onSelect: onSeparate,
              icon: <MaterialIcons name="link-off" size={14} color={Colors.gray} />,
            },
            {
              text: "Delete Both Exercises",
              onSelect: onDelete,
              icon: <FontAwesome6 name="trash" size={10} color={Colors.error} />,
              menuOptionCustomStyles: { optionText: { color: Colors.error } },
            },
          ]}
          menuOptionsCustomStyles={{ optionsContainer: { width: 210 } }}
        />
      </View>
      {children}
      {isTourTarget ? <TourTarget id={BUILD_TOUR_TARGETS.addSet}>{addRound}</TourTarget> : addRound}
      <ThemedText style={styles.sequence}>
        {label}1 → {label}2 → Rest · Repeat {rounds} {rounds === 1 ? "time" : "times"}
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderWidth: 1,
    borderColor: "rgba(198, 163, 74, 0.45)",
    borderRadius: Border.radius.md,
    padding: 8,
    gap: 8,
  },
  header: { flexDirection: "row", alignItems: "center", gap: 10, padding: 8 },
  title: { flex: 1, gap: 4 },
  label: { color: Colors.accent.primary, fontSize: 13, fontFamily: Typography.family.primary.semibold },
  subtitle: { color: Colors.icon, fontSize: 12 },
  addRound: {
    padding: 14,
    alignItems: "center",
    backgroundColor: Colors.background.secondary,
    borderRadius: Border.radius.md,
  },
  sequence: { color: Colors.icon, textAlign: "center", fontSize: 12, paddingBottom: 8 },
});
