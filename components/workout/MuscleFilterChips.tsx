import { ThemedText } from "@/components/themed-text";
import { MUSCLE_GROUPS, type MuscleGroup } from "@/constants/exercises";
import { Colors, Typography } from "@/constants/theme";
import { firstLetterToUpperCase } from "@/lib/utils/string";
import { ScrollView, StyleSheet, TouchableOpacity } from "react-native";

type Props = {
  /** Null shows every exercise. */
  selected: MuscleGroup | null;
  onSelect: (muscle: MuscleGroup | null) => void;
};

/** A sideways-scrolling row for picking one muscle, or all of them. */
export default function MuscleFilterChips({ selected, onSelect }: Props) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      style={styles.scroll}
      contentContainerStyle={styles.chips}
    >
      {[null, ...MUSCLE_GROUPS].map((muscle) => {
        const isSelected = muscle === selected;
        const label = muscle ? firstLetterToUpperCase(muscle) : "All";
        return (
          <TouchableOpacity
            key={label}
            style={[styles.chip, isSelected && styles.chipSelected]}
            hitSlop={{ top: 6, bottom: 6 }}
            onPress={() => onSelect(muscle)}
            accessibilityRole="button"
            accessibilityLabel={muscle ? `${label} exercises` : "All exercises"}
            accessibilityState={{ selected: isSelected }}
          >
            <ThemedText style={[styles.label, isSelected && styles.labelSelected]}>{label}</ThemedText>
          </TouchableOpacity>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  // Reaches the edges of the sheet, past its 20 of side padding.
  scroll: { flexGrow: 0, flexShrink: 0, marginHorizontal: -20, marginBottom: 4 },
  chips: { gap: 8, paddingHorizontal: 20 },
  chip: {
    minHeight: 32,
    justifyContent: "center",
    paddingHorizontal: 14,
    borderRadius: 16,
    backgroundColor: Colors.inputBorder,
  },
  chipSelected: { backgroundColor: Colors.accent.primary },
  label: {
    fontFamily: Typography.family.primary.semibold,
    fontSize: 13,
    lineHeight: 18,
    color: Colors.text.secondary,
  },
  labelSelected: { color: Colors.background.primary },
});
