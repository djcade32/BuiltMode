import { ThemedText } from "@/components/themed-text";
import { Colors, Typography } from "@/constants/theme";
import { StyleSheet, TouchableOpacity, type TouchableOpacityProps } from "react-native";

type Props = Omit<TouchableOpacityProps, "style"> & {
  label: string;
  isSelected: boolean;
  /** Easier to tap, for picking several muscles from a grid. */
  large?: boolean;
};

/** A rounded button for one muscle. Gold when selected. */
export default function MuscleChip({ label, isSelected, large = false, ...buttonProps }: Props) {
  return (
    <TouchableOpacity
      {...buttonProps}
      style={[
        styles.chip,
        large && styles.chipLarge,
        isSelected && styles.chipSelected,
        buttonProps.disabled && styles.chipDisabled,
      ]}
    >
      <ThemedText style={[styles.label, isSelected && styles.labelSelected]}>{label}</ThemedText>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  chip: {
    minHeight: 32,
    justifyContent: "center",
    paddingHorizontal: 14,
    borderRadius: 16,
    backgroundColor: Colors.inputBorder,
  },
  chipLarge: { minHeight: 40, borderRadius: 20 },
  chipSelected: { backgroundColor: Colors.accent.primary },
  chipDisabled: { opacity: 0.4 },
  label: {
    fontFamily: Typography.family.primary.semibold,
    fontSize: 13,
    lineHeight: 18,
    color: Colors.text.secondary,
  },
  labelSelected: { color: Colors.background.primary },
});
