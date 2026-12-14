import { ThemedText } from "@/components/themed-text";
import { Border, Colors, Typography } from "@/constants/theme";
import { DistanceUnit, ExerciseMetricType, ExerciseUnit } from "@builtmode/shared";
import AppBottomSheet, { AppBottomSheetRef } from "@/components/ui/AppBottomSheet";
import { MaterialIcons } from "@expo/vector-icons";
import { BottomSheetScrollView } from "@gorhom/bottom-sheet";
import { useRef } from "react";
import { StyleSheet, TouchableOpacity, View } from "react-native";

type UnitOption = {
  label: string;
  value: ExerciseUnit;
  description: string;
};

const WEIGHT_UNIT_OPTIONS: UnitOption[] = [
  {
    label: "Pounds",
    value: "lbs",
    description: "Track exercise weight using pounds.",
  },
  {
    label: "Kilograms",
    value: "kg",
    description: "Track exercise weight using kilograms.",
  },
];

const DISTANCE_UNIT_OPTIONS: UnitOption[] = [
  {
    label: "Miles",
    value: "mi",
    description: "Best for longer running, walking, cycling, or rowing distances.",
  },
  {
    label: "Kilometers",
    value: "km",
    description: "Track longer distances using kilometers.",
  },
  {
    label: "Meters",
    value: "m",
    description: "Best for sprints, rowing, carries, and shorter distances.",
  },
  {
    label: "Yards",
    value: "yd",
    description: "Best for field sprints, carries, and short-distance work.",
  },
];

/** A titled group of unit options. Only weight + distance shows more than one, so only it needs titles. */
type UnitSection = { title?: string; options: UnitOption[] };

const getUnitSections = (metricType: ExerciseMetricType): UnitSection[] => {
  switch (metricType) {
    case "weight_reps":
      return [{ options: WEIGHT_UNIT_OPTIONS }];

    case "distance":
      return [{ options: DISTANCE_UNIT_OPTIONS }];

    case "weight_distance":
      return [
        { title: "WEIGHT", options: WEIGHT_UNIT_OPTIONS },
        { title: "DISTANCE", options: DISTANCE_UNIT_OPTIONS },
      ];

    default:
      return [];
  }
};

type ChangeExerciseUnitSheetProps = {
  metricType: ExerciseMetricType;
  currentUnit: ExerciseUnit | null;
  /** Weight + distance only: its distance unit, since `currentUnit` holds the weight unit. */
  currentDistanceUnit?: DistanceUnit;
  exerciseName: string;
  /** Called once the sheet has finished closing, after a pick or a cancel. */
  onClose: () => void;
  onSelectUnit: (unit: ExerciseUnit) => void;
};

/** Mount only while open. */
const ChangeExerciseUnitSheet = ({
  metricType,
  currentUnit,
  currentDistanceUnit,
  exerciseName,
  onClose,
  onSelectUnit,
}: ChangeExerciseUnitSheetProps) => {
  const unitSections = getUnitSections(metricType);

  const sheetRef = useRef<AppBottomSheetRef>(null);
  const close = () => sheetRef.current?.dismiss();

  const handleSelect = (unit: ExerciseUnit) => {
    onSelectUnit(unit);
    close();
  };

  return (
    <AppBottomSheet ref={sheetRef} onClose={onClose}>
      <BottomSheetScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <View style={styles.headerTextContainer}>
            <ThemedText style={styles.title}>Change Unit</ThemedText>
            <ThemedText style={styles.subtitle}>{exerciseName}</ThemedText>
          </View>

          <TouchableOpacity onPress={close} hitSlop={10}>
            <MaterialIcons name="close" size={22} color={Colors.icon} />
          </TouchableOpacity>
        </View>

        <View style={styles.optionsContainer}>
          {unitSections.map((section) => (
            <View key={section.title ?? "units"} style={styles.optionsContainer}>
              {section.title && <ThemedText style={styles.sectionTitle}>{section.title}</ThemedText>}
              {section.options.map((option) => {
                const isSelected = option.value === currentUnit || option.value === currentDistanceUnit;

                return (
                  <TouchableOpacity
                    key={option.value}
                    style={[styles.optionCard, isSelected && styles.optionCardSelected]}
                    onPress={() => handleSelect(option.value)}
                    activeOpacity={0.85}
                  >
                    <View style={styles.optionTextContainer}>
                      <ThemedText style={[styles.optionTitle, isSelected && styles.optionTitleSelected]}>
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
          ))}

          {unitSections.length === 0 && (
            <View style={styles.emptyState}>
              <MaterialIcons name="straighten" size={24} color={Colors.icon} />

              <ThemedText style={styles.emptyStateTitle}>No unit required</ThemedText>

              <ThemedText style={styles.emptyStateDescription}>
                This metric type does not use a configurable unit.
              </ThemedText>
            </View>
          )}
        </View>
      </BottomSheetScrollView>
    </AppBottomSheet>
  );
};

export default ChangeExerciseUnitSheet;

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
  sectionTitle: {
    color: Colors.icon,
    fontFamily: Typography.family.secondary.regular,
    fontSize: 12,
    letterSpacing: 1.2,
  },
  emptyState: {
    minHeight: 140,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
    backgroundColor: Colors.background.secondary,
    borderRadius: Border.radius.md,
    padding: 20,
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  emptyStateTitle: {
    fontSize: 14,
    fontFamily: Typography.family.primary.semibold,
    color: Colors.text.primary,
  },
  emptyStateDescription: {
    fontSize: 12,
    lineHeight: 18,
    textAlign: "center",
    fontFamily: Typography.family.primary.regular,
    color: Colors.icon,
  },
});
