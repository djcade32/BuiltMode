import { ThemedText } from "@/components/themed-text";
import AppBottomSheet, { AppBottomSheetRef } from "@/components/ui/AppBottomSheet";
import SheetCloseButton from "@/components/ui/SheetCloseButton";
import { Border, Colors, Typography } from "@/constants/theme";
import type { WorkoutType } from "@builtmode/shared";
import { FontAwesome6 } from "@expo/vector-icons";
import { BottomSheetScrollView } from "@gorhom/bottom-sheet";
import { useRef } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

type WorkoutTypeOption = {
  type: WorkoutType;
  label: string;
  description: string;
  icon: "dumbbell" | "fire" | "person-running" | "shuffle" | "spa";
};

const WORKOUT_TYPE_OPTIONS: WorkoutTypeOption[] = [
  { type: "strength", label: "Strength", description: "Lifting to build strength or muscle", icon: "dumbbell" },
  { type: "conditioning", label: "Conditioning", description: "Hard efforts with short rests", icon: "fire" },
  { type: "cardio", label: "Cardio", description: "Running, cycling, rowing or similar", icon: "person-running" },
  { type: "mixed", label: "Mixed", description: "A combination of training styles", icon: "shuffle" },
  { type: "recovery", label: "Recovery", description: "Stretching, mobility and easy movement", icon: "spa" },
];

type Props = {
  selectedType: WorkoutType;
  /** Called once the sheet has finished closing, after a pick or a cancel. */
  onClose: () => void;
  onSelect: (type: WorkoutType) => void;
};

/** Mount only while open. */
export default function WorkoutTypeSheet({ selectedType, onClose, onSelect }: Props) {
  const insets = useSafeAreaInsets();
  const sheetRef = useRef<AppBottomSheetRef>(null);
  const close = () => sheetRef.current?.dismiss();

  const handleSelect = (type: WorkoutType) => {
    onSelect(type);
    close();
  };

  return (
    <AppBottomSheet ref={sheetRef} onClose={onClose}>
      <BottomSheetScrollView contentContainerStyle={[styles.content, { paddingBottom: Math.max(insets.bottom, 20) }]}>
        <View style={styles.header}>
          <ThemedText style={styles.title}>Workout Type</ThemedText>
          <SheetCloseButton onPress={close} />
        </View>

        {WORKOUT_TYPE_OPTIONS.map(({ type, label, description, icon }) => {
          const isSelected = type === selectedType;
          return (
            <Pressable
              key={type}
              style={[styles.option, isSelected && styles.optionSelected]}
              onPress={() => handleSelect(type)}
              accessibilityRole="radio"
              accessibilityState={{ checked: isSelected }}
              accessibilityLabel={`${label}, ${description}`}
            >
              <View style={styles.icon}>
                <FontAwesome6 name={icon} size={16} color={Colors.accent.primary} />
              </View>
              <View style={styles.optionText}>
                <ThemedText type="defaultSemiBold">{label}</ThemedText>
                <ThemedText style={styles.description}>{description}</ThemedText>
              </View>
              {isSelected && <FontAwesome6 name="check" size={14} color={Colors.accent.primary} />}
            </Pressable>
          );
        })}
      </BottomSheetScrollView>
    </AppBottomSheet>
  );
}

const styles = StyleSheet.create({
  content: { gap: 10, paddingHorizontal: 20, paddingTop: 12 },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 6 },
  title: { fontSize: 20, fontFamily: Typography.family.primary.bold },
  option: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 12,
    borderRadius: Border.radius.md,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
  },
  optionSelected: { borderColor: Colors.accent.primary },
  icon: { width: 24, alignItems: "center" },
  optionText: { flex: 1 },
  description: { color: Colors.icon, fontSize: 12, lineHeight: 18 },
});
