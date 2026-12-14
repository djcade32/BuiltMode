import { ThemedText } from "@/components/themed-text";
import { Border, Colors, Typography } from "@/constants/theme";
import { ExerciseMetricType } from "@/packages/shared/src";
import { MaterialIcons } from "@expo/vector-icons";
import AppBottomSheet, { AppBottomSheetRef } from "@/components/ui/AppBottomSheet";
import { BottomSheetScrollView } from "@gorhom/bottom-sheet";
import React, { useRef } from "react";
import { StyleSheet, TouchableOpacity, View } from "react-native";

type MetricOption = {
  label: string;
  value: ExerciseMetricType;
  description: string;
};

const METRIC_OPTIONS: MetricOption[] = [
  {
    label: "Weight + Reps",
    value: "weight_reps",
    description: "Best for strength movements like squats, presses, rows, and curls.",
  },
  {
    label: "Weight + Distance",
    value: "weight_distance",
    description: "Best for loaded work over a distance, like sled pushes and farmer’s carries.",
  },
  {
    label: "Reps Only",
    value: "reps_only",
    description: "Best for bodyweight or rep-based work like push ups and burpees.",
  },
  {
    label: "Duration",
    value: "duration",
    description: "Best for timed rounds like battle ropes, planks, or intervals.",
  },
  {
    label: "Distance",
    value: "distance",
    description: "Best for running, carries, sled pushes, walking, or rowing distance.",
  },
  //   {
  //     label: "Calories",
  //     value: "calories",
  //     description: "Best for machine-based work like bike, rower, ski erg, or elliptical.",
  //   },
  //   {
  //     label: "Time",
  //     value: "time",
  //     description: "Best for completion-time efforts or benchmark workouts.",
  //   },
];

type ChangeMetricTypeSheetProps = {
  currentMetricType: ExerciseMetricType;
  /** Only these metrics are offered, plus the current one so older workouts still show their choice. */
  allowedMetricTypes: ExerciseMetricType[];
  exerciseName: string;
  /** Called once the sheet has finished closing, after a pick or a cancel. */
  onClose: () => void;
  onSelectMetricType: (metricType: ExerciseMetricType) => void;
};

/** Mount only while open. */
const ChangeMetricTypeSheet = ({
  currentMetricType,
  allowedMetricTypes,
  exerciseName,
  onClose,
  onSelectMetricType,
}: ChangeMetricTypeSheetProps) => {
  const metricOptions = METRIC_OPTIONS.filter(
    (option) => option.value === currentMetricType || allowedMetricTypes.includes(option.value),
  );

  const sheetRef = useRef<AppBottomSheetRef>(null);
  const close = () => sheetRef.current?.dismiss();

  const handleSelect = (metricType: ExerciseMetricType) => {
    onSelectMetricType(metricType);
    close();
  };

  return (
    <AppBottomSheet ref={sheetRef} onClose={onClose}>
      <BottomSheetScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <View style={styles.headerTextContainer}>
            <ThemedText style={styles.title}>Change Metric</ThemedText>
            <ThemedText style={styles.subtitle}>{exerciseName}</ThemedText>
          </View>

          <TouchableOpacity onPress={close} hitSlop={10}>
            <MaterialIcons name="close" size={22} color={Colors.icon} />
          </TouchableOpacity>
        </View>

        <View style={styles.optionsContainer}>
          {metricOptions.map((option) => {
            const isSelected = option.value === currentMetricType;

            return (
              <TouchableOpacity
                key={option.value}
                style={[styles.optionCard, isSelected && styles.optionCardSelected]}
                onPress={() => handleSelect(option.value)}
                activeOpacity={0.85}
              >
                <View style={styles.optionTextContainer}>
                  <ThemedText
                    style={[styles.optionTitle, isSelected && styles.optionTitleSelected]}
                  >
                    {option.label}
                  </ThemedText>

                  <ThemedText style={styles.optionDescription}>{option.description}</ThemedText>
                </View>

                <View style={[styles.radioOuter, isSelected && styles.radioOuterSelected]}>
                  {isSelected && <View style={styles.radioInner} />}
                </View>
              </TouchableOpacity>
            );
          })}
        </View>
      </BottomSheetScrollView>
    </AppBottomSheet>
  );
};

export default ChangeMetricTypeSheet;

const styles = StyleSheet.create({
  container: {
    paddingTop: 6,
    paddingHorizontal: 20,
    paddingBottom: 28,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 16,
    marginBottom: 20,
  },
  headerTextContainer: {
    flex: 1,
    gap: 6,
  },
  title: {
    fontSize: 20,
    fontFamily: Typography.family.primary.bold,
    color: Colors.text.primary,
  },
  subtitle: {
    fontSize: 13,
    fontFamily: Typography.family.primary.medium,
    color: Colors.icon,
  },
  optionsContainer: {
    gap: 10,
  },
  optionCard: {
    borderWidth: 1,
    borderColor: Colors.cardBorder,
    backgroundColor: Colors.background.secondary,
    borderRadius: Border.radius.md,
    padding: 14,
    flexDirection: "row",
    gap: 12,
    alignItems: "center",
    justifyContent: "space-between",
  },
  optionCardSelected: {
    borderColor: Colors.accent.primary,
  },
  optionTextContainer: {
    flex: 1,
    gap: 5,
  },
  optionTitle: {
    fontSize: 14,
    fontFamily: Typography.family.primary.semibold,
    color: Colors.text.primary,
  },
  optionTitleSelected: {
    color: Colors.accent.primary,
  },
  optionDescription: {
    fontSize: 12,
    lineHeight: 18,
    fontFamily: Typography.family.primary.regular,
    color: Colors.icon,
  },
  radioOuter: {
    width: 18,
    height: 18,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: Colors.inputBorder,
    alignItems: "center",
    justifyContent: "center",
  },
  radioOuterSelected: {
    borderColor: Colors.accent.primary,
  },
  radioInner: {
    width: 9,
    height: 9,
    borderRadius: 999,
    backgroundColor: Colors.accent.primary,
  },
});
