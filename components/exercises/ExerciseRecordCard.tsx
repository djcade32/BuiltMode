import { ThemedText } from "@/components/themed-text";
import { Colors, Typography } from "@/constants/theme";
import { formatFullDate } from "@/lib/utils/exerciseRecordDisplay";
import { StyleProp, StyleSheet, TouchableOpacity, View, ViewStyle } from "react-native";

type Props = {
  title: string;
  caption: string;
  value: string;
  unit: string;
  setSummary: string;
  achievedAt: Date;
  color: string;
  isSelected: boolean;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
};

/** One PR. Tapping it charts that record's progress. */
const ExerciseRecordCard = ({ title, caption, value, unit, setSummary, achievedAt, color, isSelected, onPress, style }: Props) => (
  <TouchableOpacity
    activeOpacity={0.85}
    onPress={onPress}
    style={[styles.card, { borderColor: isSelected ? color : Colors.cardBorder }, style]}
    accessibilityRole="button"
    accessibilityState={{ selected: isSelected }}
    accessibilityLabel={`${title}: ${value} ${unit}. Chart ${title}`}
  >
    <ThemedText style={[styles.title, { color }]} numberOfLines={1}>
      {title}
    </ThemedText>
    <View style={styles.valueRow}>
      <ThemedText style={[styles.value, { color: isSelected ? color : Colors.text.primary }]} numberOfLines={1}>
        {value}
      </ThemedText>
      {unit ? <ThemedText style={styles.unit}>{unit}</ThemedText> : null}
    </View>
    <ThemedText style={styles.caption}>{caption}</ThemedText>
    <View style={styles.divider} />
    <ThemedText style={styles.setSummary} numberOfLines={1}>
      {setSummary}
    </ThemedText>
    <ThemedText style={styles.date}>{formatFullDate(achievedAt)}</ThemedText>
  </TouchableOpacity>
);

export default ExerciseRecordCard;

const styles = StyleSheet.create({
  card: {
    flex: 1,
    minWidth: 0,
    backgroundColor: Colors.background.secondary,
    borderRadius: 20,
    borderWidth: 1.5,
    paddingVertical: 18,
    paddingHorizontal: 16,
    gap: 8,
  },
  title: {
    fontSize: 13,
    fontFamily: Typography.family.primary.semibold,
  },
  valueRow: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: 6,
  },
  value: {
    fontSize: 34,
    lineHeight: 40,
    fontFamily: Typography.family.primary.bold,
    flexShrink: 1,
  },
  unit: {
    fontSize: 12,
    color: Colors.text.secondary,
    fontFamily: Typography.family.secondary.regular,
  },
  caption: {
    fontSize: 11,
    letterSpacing: 1,
    color: Colors.text.secondary,
    fontFamily: Typography.family.secondary.regular,
  },
  divider: {
    height: 1,
    backgroundColor: Colors.cardBorder,
  },
  setSummary: {
    fontSize: 14,
    fontFamily: Typography.family.secondary.medium,
  },
  date: {
    fontSize: 12,
    color: Colors.text.secondary,
  },
});
