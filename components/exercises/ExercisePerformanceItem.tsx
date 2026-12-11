import { ThemedText } from "@/components/themed-text";
import { Colors, Typography } from "@/constants/theme";
import type { SessionSummaryPart } from "@/lib/utils/exerciseRecordDisplay";
import { FontAwesome6 } from "@expo/vector-icons";
import { Fragment } from "react";
import { StyleSheet, TouchableOpacity, View } from "react-native";

type Props = {
  workoutName: string;
  date: string;
  summary: SessionSummaryPart[];
  recordTags: string[];
  /** Omitted when the workout can't be opened, e.g. during an active workout. */
  onPress?: () => void;
};

/** One past workout that included the exercise, summarized in a single line. */
const ExercisePerformanceItem = ({ workoutName, date, summary, recordTags, onPress }: Props) => (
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
        {recordTags.length > 0 && (
          <View style={styles.tags}>
            {recordTags.map((tag) => (
              <View key={tag} style={styles.tag}>
                <ThemedText style={styles.tagText}>{tag}</ThemedText>
              </View>
            ))}
          </View>
        )}
      </View>
      <ThemedText style={styles.date}>{date}</ThemedText>
      {summary.length > 0 && (
        <ThemedText style={styles.summary} numberOfLines={1}>
          {summary.map((part, index) => (
            <Fragment key={index}>
              {index > 0 && <ThemedText style={styles.label}>{" · "}</ThemedText>}
              {part.labelFirst && <ThemedText style={styles.label}>{`${part.label} `}</ThemedText>}
              <ThemedText style={styles.value}>{part.value}</ThemedText>
              {!part.labelFirst && <ThemedText style={styles.label}>{` ${part.label}`}</ThemedText>}
            </Fragment>
          ))}
        </ThemedText>
      )}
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
    gap: 6,
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  name: {
    fontSize: 16,
    fontFamily: Typography.family.primary.semibold,
    flexShrink: 1,
  },
  tags: {
    flexDirection: "row",
    gap: 6,
    marginLeft: "auto",
  },
  tag: {
    backgroundColor: Colors.accent.primary,
    borderRadius: 5,
    paddingVertical: 2,
    paddingHorizontal: 6,
  },
  tagText: {
    fontSize: 9,
    lineHeight: 13,
    letterSpacing: 1,
    color: Colors.background.primary,
    fontFamily: Typography.family.secondary.semibold,
  },
  date: {
    fontSize: 12,
    color: Colors.text.secondary,
    fontFamily: Typography.family.secondary.regular,
  },
  summary: {
    marginTop: 4,
    fontSize: 12,
  },
  value: {
    fontSize: 12,
    color: Colors.text.primary,
    fontFamily: Typography.family.secondary.semibold,
  },
  label: {
    fontSize: 12,
    color: Colors.text.secondary,
    fontFamily: Typography.family.secondary.regular,
  },
});
