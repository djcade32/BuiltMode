import { Border, Colors } from "@/constants/theme";
import { FontAwesome6, MaterialCommunityIcons, MaterialIcons } from "@expo/vector-icons";
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { ThemedText } from "../themed-text";
import DropdownMenu from "../ui/DropdownMenu";

type Props = {
  label: string;
  restSeconds?: number;
  onConfigureRest?: () => void;
  totalRounds: number;
  completedRounds: number;
  canRemoveRound: boolean;
  /** Left out once the superset has started. */
  onAddExercises?: () => void;
  children: ReactNode;
  onRemoveRound: () => void;
  onSeparate: () => void;
  onDelete: () => void;
};

export default function ActiveSupersetGroup({
  label,
  restSeconds,
  onConfigureRest,
  totalRounds,
  completedRounds,
  canRemoveRound,
  onAddExercises,
  children,
  onRemoveRound,
  onSeparate,
  onDelete,
}: Props) {
  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <View style={styles.titleRow}>
            <MaterialIcons name="link" size={18} color={Colors.accent.primary} />
            <ThemedText style={{ color: Colors.accent.primary }}>SUPERSET {label}</ThemedText>
          </View>
          <ThemedText style={styles.progress}>
            {completedRounds}/{totalRounds} rounds completed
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
            ...(onAddExercises
              ? [
                  {
                    text: "Add Exercises",
                    onSelect: onAddExercises,
                    icon: <MaterialIcons name="add" size={14} color={Colors.icon} />,
                  },
                ]
              : []),
            {
              text: "Remove Last Round",
              onSelect: onRemoveRound,
              disabled: !canRemoveRound,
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
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderWidth: 1,
    borderColor: "rgba(198, 163, 74, 0.4)",
    borderRadius: Border.radius.md,
    marginVertical: 8,
    overflow: "hidden",
  },
  header: { flexDirection: "row", alignItems: "center", padding: 12 },
  progress: { color: Colors.icon, fontSize: 12, marginTop: 4 },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 6 },
});
