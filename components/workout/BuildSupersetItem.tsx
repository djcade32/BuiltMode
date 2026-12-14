import { Border, Colors, Typography } from "@/constants/theme";
import { BUILD_TOUR_TARGETS } from "@/lib/tours/buildWorkoutTours";
import { FontAwesome6, MaterialCommunityIcons, MaterialIcons } from "@expo/vector-icons";
import { TourTarget } from "@wrack/react-native-tour-guide";
import { ReactNode } from "react";
import { StyleSheet, TouchableOpacity, View } from "react-native";
import { ThemedText } from "../themed-text";
import DropdownMenu from "../ui/DropdownMenu";
import RestTimerLabel from "./RestTimerLabel";

type Props = {
  label: string;
  restSeconds?: number;
  onConfigureRest?: () => void;
  exerciseCount: number;
  rounds: number;
  children: ReactNode;
  isTourTarget?: boolean;
  onAddExercises: () => void;
  onAddRound: () => void;
  onRemoveRound: () => void;
  onSeparate: () => void;
  onDelete: () => void;
};

export default function BuildSupersetItem({
  label,
  restSeconds,
  onConfigureRest,
  exerciseCount,
  rounds,
  children,
  isTourTarget,
  onAddExercises,
  onAddRound,
  onRemoveRound,
  onSeparate,
  onDelete,
}: Props) {
  const addRound = (
    <TouchableOpacity onPress={onAddRound} accessibilityRole="button" style={styles.addRound}>
      <ThemedText style={styles.label}>ADD ROUND</ThemedText>
    </TouchableOpacity>
  );
  const sequence = Array.from({ length: exerciseCount }, (_, index) => `${label}${index + 1}`).join(" → ");
  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View style={styles.title}>
          <ThemedText style={styles.label}>SUPERSET {label}</ThemedText>
          <RestTimerLabel seconds={restSeconds} isSuperset />
          <ThemedText style={styles.subtitle}>
            {exerciseCount} exercises · {rounds} {rounds === 1 ? "round" : "rounds"}
          </ThemedText>
        </View>
        <DropdownMenu
          options={[
            ...(onConfigureRest
              ? [
                  {
                    text: "Rest Timer",
                    onSelect: onConfigureRest,
                    icon: <MaterialCommunityIcons name="timer-outline" size={14} color={Colors.icon} />,
                  },
                ]
              : []),
            {
              text: "Add Exercises",
              onSelect: onAddExercises,
              icon: <MaterialIcons name="add" size={14} color={Colors.icon} />,
            },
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
              text: "Delete All Exercises",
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
        {sequence} → Rest · Repeat {rounds} {rounds === 1 ? "time" : "times"}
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
