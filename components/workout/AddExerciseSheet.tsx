import { useCustomExercises } from "@/hooks/workouts/useCustomExercises";
import { MAX_MAIN_MUSCLES, saveCustomExerciseRequestSchema, SaveCustomExerciseRequest } from "@/packages/shared/src/schemas/custom-exercise";
import { useUserStore } from "@/stores/user-store";
import { ThemedText } from "@/components/themed-text";
import { EXERCISES_GROUPED, type MuscleGroup } from "@/constants/exercises";
import { Border, Colors, Typography } from "@/constants/theme";
import { getStartingSetCount } from "@/lib/utils/startingSets";
import { firstLetterToUpperCase } from "@/lib/utils/string";
import { Exercise, ExerciseMetricType, ExerciseType, getDefaultUnits, toCustomExerciseId } from "@builtmode/shared";
import { Entypo, MaterialIcons } from "@expo/vector-icons";
import { BottomSheetScrollView, BottomSheetSectionList } from "@gorhom/bottom-sheet";
import { useEffect, useMemo, useRef, useState } from "react";
import { Alert, Pressable, StyleSheet, TouchableOpacity, View } from "react-native";
import { v4 as uuidv4 } from "uuid";
import { ThemedView } from "../themed-view";
import AppBottomSheet, { AppBottomSheetRef } from "../ui/AppBottomSheet";
import SheetCloseButton, { SHEET_CLOSE_BUTTON_SIZE } from "@/components/ui/SheetCloseButton";
import Input from "../ui/Input";
import MuscleFilterChips from "./MuscleFilterChips";
import MusclePicker from "./MusclePicker";
import ThemedButton from "../ui/ThemedButton";

const SECTION_TITLES = ["strength", "conditioning", "cardio", "recovery"];
const RECOVERY_FIRST_TITLES = ["recovery", "strength", "conditioning", "cardio"];
const COMPLETION_OPTION = "Completion Only";
const METRICS = ["Weight + Reps", "Weight + Distance", "Reps Only", "Duration", "Distance", COMPLETION_OPTION];

const METRIC_LABELS: Partial<Record<ExerciseMetricType, string>> = {
  weight_reps: "Weight + Reps",
  weight_distance: "Weight + Distance",
  reps_only: "Reps Only",
  completion: "Completion Only",
};

type ExerciseOption = {
  name: string;
  type: ExerciseType;
  metricType: ExerciseMetricType;
  /** Missing only for a custom exercise added without saving it. */
  exerciseId?: string;
  isSaved?: boolean;
  /** Missing for most cardio, and for custom exercises without any picked. */
  mainMuscles?: MuscleGroup[];
  supportingMuscles?: MuscleGroup[];
};

const formatMuscles = (muscles: MuscleGroup[]) => muscles.map(firstLetterToUpperCase).join(", ");

/** The small line under an exercise's name, such as "Chest · also Triceps, Shoulders". */
const getOptionDetail = ({ isSaved, metricType, mainMuscles, supportingMuscles }: ExerciseOption) => {
  if (isSaved) {
    const metric = METRIC_LABELS[metricType] ?? firstLetterToUpperCase(metricType);
    return ["Saved", metric, ...(mainMuscles?.length ? [formatMuscles(mainMuscles)] : [])].join(" • ");
  }
  if (!mainMuscles?.length) return null;
  const alsoWorks = supportingMuscles?.length ? ` · also ${formatMuscles(supportingMuscles)}` : "";
  return formatMuscles(mainMuscles) + alsoWorks;
};

// The same name can legitimately use a different category or metric.
const getOptionKey = (option: ExerciseOption) =>
  JSON.stringify([option.type, option.metricType, option.name.trim().replace(/\s+/g, " ").toLowerCase()]);

type Props = {
  /** Called once the sheet has finished closing, after an add or a cancel. */
  onClose: () => void;
  onAdd: (exercises: Exercise[]) => void;
  /** Lists recovery exercises above the rest, for recovery workouts. */
  recoveryFirst?: boolean;
};

/** Mount only while open, so each opening starts with an empty search and selection. */
const AddExerciseSheet = ({ onClose, onAdd, recoveryFirst = false }: Props) => {
  const sheetRef = useRef<AppBottomSheetRef>(null);
  const uid = useUserStore((state) => state.user?.uid) ?? "";
  // Stays open while a new exercise saves, so a swipe can't close it just before the
  // save adds the exercise anyway.
  const [isSaving, setIsSaving] = useState(false);

  // Full height, just below the status bar, so the list has room above the keyboard.
  return (
    <AppBottomSheet ref={sheetRef} onClose={onClose} height="100%" dismissible={!isSaving}>
      {/* A new account gets fresh form state and its own pending-save lifetime. */}
      <AddExerciseSheetContent
        key={uid}
        uid={uid}
        onAdd={onAdd}
        recoveryFirst={recoveryFirst}
        onSavingChange={setIsSaving}
        onDone={() => sheetRef.current?.dismiss()}
      />
    </AppBottomSheet>
  );
};

type ContentProps = Pick<Props, "onAdd" | "recoveryFirst"> & {
  uid: string;
  onSavingChange: (isSaving: boolean) => void;
  onDone: () => void;
};

/**
 * The search text, selection and new-exercise form live here, inside the sheet, so the
 * inputs get each keystroke in the same render. See "Controlled inputs" in AppBottomSheet.
 */
const AddExerciseSheetContent = ({ onAdd, recoveryFirst, uid, onSavingChange, onDone }: ContentProps) => {
  const { exercises: savedExercises, isLoading, error, refetch, save } = useCustomExercises(uid, true);
  const [isSaving, setIsSaving] = useState(false);
  const savingRef = useRef(false);
  const sessionRef = useRef(0);
  const [query, setQuery] = useState("");
  const [muscleFilter, setMuscleFilter] = useState<MuscleGroup | null>(null);
  // Kept in tap order so exercises are added in the order the user picked them.
  const [selectedOptions, setSelectedOptions] = useState<ExerciseOption[]>([]);
  const [newExerciseInput, setNewExerciseInput] = useState("");
  const [showAddExerciseView, setShowAddExerciseView] = useState(false);
  const [newExerciseWorkoutType, setNewExerciseWorkoutType] = useState(SECTION_TITLES[0]);
  const [newExerciseMetric, setNewExerciseMetric] = useState(METRICS[0]);
  const [newExerciseMuscles, setNewExerciseMuscles] = useState<MuscleGroup[]>([]);
  const isClosingRef = useRef(false);

  useEffect(() => () => { sessionRef.current += 1; }, []);
  useEffect(() => { onSavingChange(isSaving); }, [isSaving, onSavingChange]);

  const filteredExerciseGroups = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    const titles = recoveryFirst ? RECOVERY_FIRST_TITLES : SECTION_TITLES;
    return titles.map((title) => {
      const builtIn: ExerciseOption[] = (EXERCISES_GROUPED[title] ?? [])
        .map(({ id, name, type, defaultMetricType, mainMuscles, supportingMuscles }) => ({
          name, type, metricType: defaultMetricType, exerciseId: id, mainMuscles, supportingMuscles,
        }))
        .sort((a, b) => a.name.localeCompare(b.name));
      const builtInKeys = new Set(builtIn.map(getOptionKey));
      const custom: ExerciseOption[] = savedExercises
        .filter((exercise) => exercise.type === title && !builtInKeys.has(getOptionKey(exercise)))
        .map(({ id, name, type, metricType, mainMuscles }) => ({
          name, type, metricType, exerciseId: toCustomExerciseId(id), isSaved: true, mainMuscles,
        }))
        .sort((a, b) => a.name.localeCompare(b.name));
      return {
        title: title.toUpperCase(),
        data: [...builtIn, ...custom].filter((exercise) =>
          exercise.name.toLowerCase().includes(normalized)
          && (!muscleFilter || exercise.mainMuscles?.includes(muscleFilter))),
      };
    }).filter((section) => section.data.length > 0);
  }, [query, muscleFilter, savedExercises, recoveryFirst]);

  // The sheet keeps showing this content while it slides away, so ignore typing and any
  // save that finishes from here on. Unmounting then clears the form.
  const handleClose = () => {
    sessionRef.current += 1;
    isClosingRef.current = true;
    onDone();
  };

  const buildExerciseObject = (item: ExerciseOption) => {
    const { name, metricType, exerciseId } = item;
    const id = `${uuidv4()}-exercise`;

    const exercise: Exercise = {
      id,
      ...(exerciseId ? { exerciseId } : {}),
      name,
      metricType,
      ...getDefaultUnits(metricType),
      sets: Array.from({ length: getStartingSetCount(item) }, () => ({ id: `${uuidv4()}-set` })),
    };
    return exercise;
  };

  const selectedKeys = useMemo(() => new Set(selectedOptions.map(getOptionKey)), [selectedOptions]);
  const selectedCount = selectedOptions.length;

  const handleToggleOption = (option: ExerciseOption) => {
    const key = getOptionKey(option);
    setSelectedOptions((prev) =>
      prev.some((selected) => getOptionKey(selected) === key)
        ? prev.filter((selected) => getOptionKey(selected) !== key)
        : [...prev, option],
    );
  };

  // Adds every selected exercise (plus an optional custom one) and closes the sheet.
  const handleAdd = (customOption?: ExerciseOption) => {
    const options = customOption
      ? [...selectedOptions.filter((option) => getOptionKey(option) !== getOptionKey(customOption)), customOption]
      : selectedOptions;
    if (options.length === 0) return;

    onAdd(options.map(buildExerciseObject));
    handleClose();
  };

  const getExerciseMetric = (type: string): ExerciseMetricType => {
    switch (type) {
      case "Weight + Reps":
        return "weight_reps";
      case "Weight + Distance":
        return "weight_distance";
      case "Reps Only":
        return "reps_only";
      case "Distance":
        return "distance";
      case "Duration":
        return "duration";
      case COMPLETION_OPTION:
        return "completion";
      default:
        return "weight_reps";
    }
  };

  const saveAndAdd = async (option: SaveCustomExerciseRequest) => {
    if (savingRef.current) return;
    const session = sessionRef.current;
    const isCurrent = () => session === sessionRef.current && !isClosingRef.current
      && useUserStore.getState().user?.uid === uid;
    savingRef.current = true;
    setIsSaving(true);
    try {
      const saved = await save(option);
      if (isCurrent()) handleAdd({ ...option, exerciseId: toCustomExerciseId(saved.id) });
    } catch {
      if (isCurrent()) {
        Alert.alert("Unable to save exercise", "Try again, or add it to this workout without saving it for reuse.", [
          { text: "Cancel", style: "cancel" },
          { text: "Add Without Saving", onPress: () => { if (isCurrent()) handleAdd(option); } },
          { text: "Retry", onPress: () => { if (isCurrent()) void saveAndAdd(option); } },
        ]);
      }
    } finally {
      if (isCurrent()) {
        savingRef.current = false;
        setIsSaving(false);
      }
    }
  };

  const handleCreate = () => {
    const parsed = saveCustomExerciseRequestSchema.safeParse({
      name: newExerciseInput,
      type: newExerciseWorkoutType,
      metricType: getExerciseMetric(newExerciseMetric),
      ...(newExerciseMuscles.length > 0 && { mainMuscles: newExerciseMuscles }),
    });
    if (!parsed.success) {
      Alert.alert("Invalid exercise", "Enter an exercise name between 1 and 100 characters.");
      return;
    }
    void saveAndAdd(parsed.data);
  };

  return (
    <View style={styles.container}>
      {showAddExerciseView ? (
        <View style={{ flex: 1 }}>
          <View style={styles.newExerciseHeader}>
            <TouchableOpacity
              disabled={isSaving}
              onPress={() => {
                setShowAddExerciseView(false);
                setNewExerciseWorkoutType(SECTION_TITLES[0]);
                setNewExerciseMetric(METRICS[0]);
                setNewExerciseMuscles([]);
                setNewExerciseInput("");
              }}
              style={{ position: "absolute", zIndex: 100 }}
            >
              <MaterialIcons name="keyboard-arrow-left" size={24} color={Colors.icon} />
            </TouchableOpacity>

            <ThemedText type="defaultSemiBold" style={{ textAlign: "center" }}>
              NEW EXERCISE
            </ThemedText>
          </View>

          <View>
            <ThemedText style={styles.exerciseSectionSubtitle}>EXERCISE NAME</ThemedText>
            <Input
              inBottomSheet
              maxLength={100}
              editable={!isSaving}
              autoCapitalize="words"
              placeholder="e.g., Cable Tricep Pushdowns"
              placeholderTextColor={Colors.icon}
              value={newExerciseInput}
              onChangeText={(text) => {
                if (isClosingRef.current) return;
                setNewExerciseInput(text);
              }}
              containerStyle={{
                marginBottom: 16,
              }}
            />
          </View>
          <BottomSheetScrollView
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ paddingBottom: 24 }}
          >
            <View>
              <ThemedText style={styles.exerciseSectionSubtitle}>EXERCISE TYPE</ThemedText>
              {SECTION_TITLES.map((title) => (
                <Pressable
                  key={title}
                  style={[
                    styles.row,
                    {
                      justifyContent: "center",
                      borderColor:
                        newExerciseWorkoutType === title ? Colors.accent.primary : Colors.cardBorder,
                    },
                  ]}
                  disabled={isSaving}
                  onPress={() => setNewExerciseWorkoutType(title)}
                >
                  <ThemedText style={{ fontFamily: Typography.family.primary.bold }}>
                    {firstLetterToUpperCase(title)}
                  </ThemedText>
                </Pressable>
              ))}
            </View>
            <View style={{ marginTop: 16 }}>
              <ThemedText style={[styles.exerciseSectionSubtitle, { marginBottom: 4 }]}>MAIN MUSCLES</ThemedText>
              <ThemedText style={styles.muscleHint}>{`Optional. Pick up to ${MAX_MAIN_MUSCLES}.`}</ThemedText>
              <MusclePicker selected={newExerciseMuscles} onChange={setNewExerciseMuscles} disabled={isSaving} />
            </View>
            <View style={{ marginTop: 24 }}>
              <ThemedText style={styles.exerciseSectionSubtitle}>EXERCISE METRICS</ThemedText>
              {METRICS.map((metric) => (
                <Pressable
                  key={metric}
                  style={[
                    styles.row,
                    {
                      justifyContent: "center",
                      borderColor: newExerciseMetric === metric ? Colors.accent.primary : Colors.cardBorder,
                    },
                  ]}
                  disabled={isSaving}
                  onPress={() => setNewExerciseMetric(metric)}
                >
                  <ThemedText style={{ fontFamily: Typography.family.primary.bold }}>{metric}</ThemedText>
                </Pressable>
              ))}
            </View>
            <View style={{ marginTop: 20 }}>
              <ThemedButton
                title="SAVE & ADD EXERCISE"
                disabled={isSaving}
                isLoading={isSaving}
                onPress={handleCreate}
              />
            </View>
          </BottomSheetScrollView>
        </View>
      ) : (
        <>
          <View style={styles.header}>
            <TouchableOpacity
              style={{ width: SHEET_CLOSE_BUTTON_SIZE }}
              hitSlop={11}
              onPress={() => setShowAddExerciseView(true)}
            >
              <Entypo name="plus" size={20} color={Colors.accent.primary} />
            </TouchableOpacity>

            <ThemedText type="defaultSemiBold">ADD EXERCISE</ThemedText>
            <SheetCloseButton onPress={handleClose} />
          </View>

          <Input
            inBottomSheet
            clearable
            autoCapitalize="words"
            placeholder="Search exercises"
            placeholderTextColor={Colors.icon}
            value={query}
            onChangeText={(text) => {
              if (isClosingRef.current) return;
              setQuery(text);
            }}
            containerStyle={{
              marginBottom: 16,
            }}
            preIcon={{
              familyIcon: MaterialIcons,
              name: "search",
            }}
          />

          <MuscleFilterChips selected={muscleFilter} onSelect={setMuscleFilter} />

          {isLoading ? <ThemedText style={{ color: Colors.icon }}>Loading saved exercises…</ThemedText> : null}
          {error ? (
            <TouchableOpacity accessibilityRole="button" onPress={() => { void refetch(); }}>
              <ThemedText style={{ color: Colors.error }}>Saved exercises couldn’t load. Tap to retry.</ThemedText>
            </TouchableOpacity>
          ) : null}
          <BottomSheetSectionList
            // A new list for each muscle, so it starts at the top.
            key={muscleFilter ?? "all"}
            showsVerticalScrollIndicator={false}
            sections={filteredExerciseGroups}
            keyExtractor={getOptionKey}
            renderSectionHeader={({ section }) => (
              <ThemedView style={{ marginBottom: 5, paddingTop: 15 }}>
                <ThemedText style={styles.exerciseSectionSubtitle}>{section.title}</ThemedText>
              </ThemedView>
            )}
            renderItem={({ item }) => {
              const isSelected = selectedKeys.has(getOptionKey(item));
              const detail = getOptionDetail(item);
              return (
                <TouchableOpacity
                  style={[styles.row, isSelected && styles.selectedRow]}
                  onPress={() => handleToggleOption(item)}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: isSelected }}
                >
                  <View style={{ flex: 1 }}>
                    <ThemedText>{item.name}</ThemedText>
                    {detail ? <ThemedText style={styles.optionDetail}>{detail}</ThemedText> : null}
                  </View>
                  <MaterialIcons
                    name={isSelected ? "check-circle" : "radio-button-unchecked"}
                    size={22}
                    color={isSelected ? Colors.accent.primary : Colors.icon}
                  />
                </TouchableOpacity>
              );
            }}
            contentContainerStyle={[
              {
                paddingBottom: 24,
              },
            ]}
            keyboardShouldPersistTaps="handled"
            // Scrolling closes the keyboard, so the whole list shows above the Add button.
            keyboardDismissMode="on-drag"
            // An inline component function would remount the button on
            // each active-workout timer update, interrupting presses.
            ListEmptyComponent={(
              <View
                style={{
                  justifyContent: "center",
                  alignItems: "center",
                  gap: 10,
                  paddingTop: 16,
                }}
              >
                {muscleFilter ? (
                  // The exercise may be listed under another muscle, so don't offer to create it yet.
                  <>
                    <ThemedText style={{ color: Colors.icon }}>{`No ${muscleFilter} exercises match`}</ThemedText>
                    <ThemedButton title="SHOW ALL MUSCLES" onPress={() => setMuscleFilter(null)} />
                  </>
                ) : (
                  <>
                    <ThemedText style={{ color: Colors.icon }}>Exercise not listed</ThemedText>
                    <ThemedButton
                      title="CREATE EXERCISE"
                      onPress={() => {
                        setNewExerciseInput(query);
                        setShowAddExerciseView(true);
                        setQuery("");
                      }}
                    />
                  </>
                )}
              </View>
            )}
          />

          {selectedCount > 0 && (
            <View style={styles.selectionFooter}>
              <View style={styles.selectionSummary}>
                <ThemedText style={styles.selectedCountText}>{selectedCount} selected</ThemedText>
                <TouchableOpacity onPress={() => setSelectedOptions([])} accessibilityRole="button">
                  <ThemedText style={styles.clearText}>Clear</ThemedText>
                </TouchableOpacity>
              </View>
              <ThemedButton
                title={`ADD ${selectedCount} ${selectedCount === 1 ? "EXERCISE" : "EXERCISES"}`}
                onPress={() => handleAdd()}
              />
            </View>
          )}
        </>
      )}
    </View>
  );
};

export default AddExerciseSheet;

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingTop: 6,
    paddingHorizontal: 20,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 16,
  },

  listContent: {
    paddingBottom: 20,
  },
  row: {
    minHeight: 62,
    paddingVertical: 14,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
    borderRadius: Border.radius.md,
    backgroundColor: Colors.background.secondary,
    marginBottom: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  selectedRow: {
    borderColor: Colors.accent.primary,
  },
  optionDetail: {
    color: Colors.icon,
    fontSize: 12,
    lineHeight: 16,
  },
  selectionFooter: {
    gap: 12,
    paddingTop: 12,
    paddingBottom: 28,
    borderTopWidth: 1,
    borderColor: Colors.cardBorder,
  },
  selectionSummary: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  selectedCountText: {
    fontFamily: Typography.family.primary.semibold,
  },
  clearText: {
    color: Colors.accent.primary,
    fontSize: Typography.size.xs,
  },
  exerciseSectionSubtitle: {
    color: Colors.icon,
    fontSize: 12,
    fontFamily: Typography.family.primary.semibold,
    letterSpacing: 1.8,
    marginBottom: 12,
  },

  muscleHint: {
    color: Colors.icon,
    fontSize: 13,
    lineHeight: 18,
    marginBottom: 12,
  },
  newExerciseHeader: {
    position: "relative",
    marginBottom: 16,
  },

  notListedButtonContainer: {
    borderWidth: 1,
    borderColor: Colors.cardBorder,
    borderRadius: Border.radius.md,
    padding: 16,
    marginHorizontal: 24,
  },
  notListedButton: {
    fontFamily: Typography.family.primary.semibold,
    fontSize: 12,
    color: Colors.gray,
    textAlign: "center",
    letterSpacing: 1.2,
  },
});
