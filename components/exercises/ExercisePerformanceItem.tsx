import { ThemedText } from "@/components/themed-text";
import { Colors, Typography } from "@/constants/theme";
import { FontAwesome6 } from "@expo/vector-icons";
import { StyleSheet, TouchableOpacity, View } from "react-native";

type Props = {
  workoutName: string;
  date: string;
  sets: string;
  recordTags: string[];
  /** Omitted when the workout can't be opened, e.g. during an active workout. */
  onPress?: () => void;
};

/** One past workout that included the exercise. */
const ExercisePerformanceItem = ({ workoutName, date, sets, recordTags, onPress }: Props) => (
  <TouchableOpacity
    activeOpacity={0.85}
    disabled={!onPress}
    onPress={onPress}
    style={styles.container}
    accessibilityRole={onPress ? "button" : undefined}
  >
    <View style={styles.content}>
      <View style={styles.titleRow}>
        <ThemedText style={styles.name} numberOfLines={1}>
          {workoutName}
        </ThemedText>
        {recordTags.map((tag) => (
          <View key={tag} style={styles.tag}>
            <ThemedText style={styles.tagText}>{tag}</ThemedText>
          </View>
        ))}
      </View>
      <ThemedText style={styles.date}>{date}</ThemedText>
      {sets ? <ThemedText style={styles.sets}>{sets}</ThemedText> : null}
    </View>
    {onPress ? <FontAwesome6 name="chevron-right" size={12} color={Colors.text.secondary} /> : null}
  </TouchableOpacity>
);

export default ExercisePerformanceItem;

const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: Colors.background.secondary,
    borderColor: Colors.cardBorder,
    borderWidth: 1,
    borderRadius: 20,
    paddingVertical: 16,
    paddingHorizontal: 18,
  },
  content: {
    flex: 1,
    minWidth: 0,
    gap: 8,
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 8,
  },
  name: {
    fontSize: 16,
    fontFamily: Typography.family.primary.semibold,
    flexShrink: 1,
  },
  tag: {
    backgroundColor: Colors.accent.primary,
    borderRadius: 5,
    paddingVertical: 2,
    paddingHorizontal: 6,
  },
  tagText: {
    fontSize: 10,
    lineHeight: 14,
    letterSpacing: 1,
    color: Colors.background.primary,
    fontFamily: Typography.family.secondary.semibold,
  },
  date: {
    fontSize: 12,
    color: Colors.text.secondary,
    fontFamily: Typography.family.secondary.regular,
  },
  sets: {
    fontSize: 13,
    color: "#D1D5DB",
    fontFamily: Typography.family.secondary.regular,
  },
});
