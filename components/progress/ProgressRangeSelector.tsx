import { ThemedText } from "@/components/themed-text";
import { Border, Colors, Typography } from "@/constants/theme";
import { PROGRESS_RANGES, ProgressRange } from "@/lib/utils/progress";
import { Pressable, StyleSheet, View } from "react-native";

type Props = {
  value: ProgressRange;
  onChange: (range: ProgressRange) => void;
};

/** The 4W / 12W / 1Y / All Time switch at the top of the Progress screen. */
export default function ProgressRangeSelector({ value, onChange }: Props) {
  return (
    <View style={styles.container} accessibilityRole="tablist">
      {PROGRESS_RANGES.map((range) => {
        const isSelected = range.value === value;
        return (
          <Pressable
            key={range.value}
            accessibilityRole="tab"
            accessibilityState={{ selected: isSelected }}
            onPress={() => onChange(range.value)}
            style={[styles.option, isSelected && styles.selected]}
          >
            <ThemedText style={[styles.label, isSelected && styles.selectedLabel]}>{range.label}</ThemedText>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    backgroundColor: Colors.background.secondary,
    borderColor: Colors.cardBorder,
    borderWidth: 1,
    borderRadius: Border.radius.md,
    padding: 3,
  },
  option: {
    flex: 1,
    alignItems: "center",
    paddingVertical: 8,
    borderRadius: Border.radius.sm,
  },
  selected: {
    backgroundColor: Colors.accent.primary,
  },
  label: {
    fontFamily: Typography.family.secondary.semibold,
    fontSize: 12,
    color: Colors.text.secondary,
  },
  selectedLabel: {
    color: Colors.background.primary,
  },
});
