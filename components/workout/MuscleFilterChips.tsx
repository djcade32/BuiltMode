import MuscleChip from "@/components/workout/MuscleChip";
import { MUSCLE_GROUPS, type MuscleGroup } from "@/constants/exercises";
import { firstLetterToUpperCase } from "@/lib/utils/string";
import { ScrollView, StyleSheet } from "react-native";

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
          <MuscleChip
            key={label}
            label={label}
            isSelected={isSelected}
            hitSlop={{ top: 6, bottom: 6 }}
            onPress={() => onSelect(muscle)}
            accessibilityRole="button"
            accessibilityLabel={muscle ? `${label} exercises` : "All exercises"}
            accessibilityState={{ selected: isSelected }}
          />
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  // Reaches the edges of the sheet, past its 20 of side padding.
  scroll: { flexGrow: 0, flexShrink: 0, marginHorizontal: -20, marginBottom: 4 },
  chips: { gap: 8, paddingHorizontal: 20 },
});
