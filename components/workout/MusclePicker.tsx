import MuscleChip from "@/components/workout/MuscleChip";
import { MUSCLE_GROUPS, type MuscleGroup } from "@/constants/exercises";
import { firstLetterToUpperCase } from "@/lib/utils/string";
import { MAX_MAIN_MUSCLES } from "@/packages/shared/src/schemas/custom-exercise";
import { StyleSheet, View } from "react-native";

type Props = {
  selected: MuscleGroup[];
  onChange: (muscles: MuscleGroup[]) => void;
  disabled?: boolean;
};

/** Every muscle as a chip. At the limit, only the selected ones can still be tapped. */
export default function MusclePicker({ selected, onChange, disabled = false }: Props) {
  const isFull = selected.length >= MAX_MAIN_MUSCLES;

  return (
    <View style={styles.chips}>
      {MUSCLE_GROUPS.map((muscle) => {
        const isSelected = selected.includes(muscle);
        const isDisabled = disabled || (isFull && !isSelected);
        return (
          <MuscleChip
            key={muscle}
            large
            label={firstLetterToUpperCase(muscle)}
            isSelected={isSelected}
            disabled={isDisabled}
            onPress={() =>
              onChange(isSelected ? selected.filter((other) => other !== muscle) : [...selected, muscle])}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: isSelected, disabled: isDisabled }}
          />
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
});
