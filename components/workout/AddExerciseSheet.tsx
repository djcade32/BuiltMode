import { useCustomExercises } from "@/hooks/workouts/useCustomExercises";
import { saveCustomExerciseRequestSchema, SaveCustomExerciseRequest } from "@/packages/shared/src/schemas/custom-exercise";
import { useUserStore } from "@/stores/user-store";
import { ThemedText } from "@/components/themed-text";
import { EXERCISES_GROUPED } from "@/constants/exercises";
import { Border, Colors, Typography } from "@/constants/theme";
import { firstLetterToUpperCase } from "@/lib/utils/string";
import { Exercise, ExerciseMetricType, ExerciseType, getDefaultUnits, toCustomExerciseId } from "@builtmode/shared";
import { Entypo, MaterialIcons } from "@expo/vector-icons";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  SectionList,
  StyleSheet,
  TouchableOpacity,
  View,
} from "react-native";
import { v4 as uuidv4 } from "uuid";
import { ThemedView } from "../themed-view";
import Input from "../ui/Input";
import ThemedButton from "../ui/ThemedButton";

const SECTION_TITLES = ["strength", "conditioning", "cardio"];
const METRICS = ["Weight + Reps", "Weight + Distance", "Reps Only", "Duration", "Distance"];

const METRIC_LABELS: Partial<Record<ExerciseMetricType, string>> = {
  weight_reps: "Weight + Reps",
  weight_distance: "Weight + Distance",
  reps_only: "Reps Only",
};

type ExerciseOption = {
  name: string;
  type: ExerciseType;
  metricType: ExerciseMetricType;
  /** Missing only for a custom exercise added without saving it. */
  exerciseId?: string;
  isSaved?: boolean;
};

// The same name can legitimately use a different category or metric.
const getOptionKey = (option: ExerciseOption) =>
  JSON.stringify([option.type, option.metricType, option.name.trim().replace(/\s+/g, " ").toLowerCase()]);

type Props = {
  visible: boolean;
  onClose: () => void;
  onAdd: (exercises: Exercise[]) => void;
};

const AddExerciseSheet = (props: Props) => {
  const uid = useUserStore((state) => state.user?.uid) ?? "";
  // Each opening and account gets fresh form state and its own pending-save lifetime.
  return <AddExerciseSheetContent key={`${uid}:${props.visible}`} {...props} uid={uid} />;
};

const AddExerciseSheetContent = ({ visible, onClose, onAdd, uid }: Props & { uid: string }) => {
  const { exercises: savedExercises, isLoading, error, refetch, save } = useCustomExercises(uid, visible);
  const [isSaving, setIsSaving] = useState(false);
  const savingRef = useRef(false);
  const sessionRef = useRef(0);
  const [query, setQuery] = useState("");
  // Kept in tap order so exercises are added in the order the user picked them.
  const [selectedOptions, setSelectedOptions] = useState<ExerciseOption[]>([]);
  const [newExerciseInput, setNewExerciseInput] = useState("");
  const [showAddExerciseView, setShowAddExerciseView] = useState(false);
  const [newExerciseWorkoutType, setNewExerciseWorkoutType] = useState(SECTION_TITLES[0]);
  const [newExerciseMetric, setNewExerciseMetric] = useState(METRICS[0]);
  const isClosingRef = useRef(false);

  useEffect(() => () => { sessionRef.current += 1; }, []);

  const filteredExerciseGroups = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return SECTION_TITLES.map((title) => {
      const builtIn: ExerciseOption[] = (EXERCISES_GROUPED[title] ?? [])
        .map(({ id, name, type, defaultMetricType }) => ({ name, type, metricType: defaultMetricType, exerciseId: id }))
        .sort((a, b) => a.name.localeCompare(b.name));
      const builtInKeys = new Set(builtIn.map(getOptionKey));
      const custom: ExerciseOption[] = savedExercises
        .filter((exercise) => exercise.type === title && !builtInKeys.has(getOptionKey(exercise)))
        .map(({ id, name, type, metricType }) => ({ name, type, metricType, exerciseId: toCustomExerciseId(id), isSaved: true }))
        .sort((a, b) => a.name.localeCompare(b.name));
      return {
        title: title.toUpperCase(),
        data: [...builtIn, ...custom].filter((exercise) => exercise.name.toLowerCase().includes(normalized)),
      };
    }).filter((section) => section.data.length > 0);
  }, [query, savedExercises]);

  const handleClose = () => {
    sessionRef.current += 1;
    isClosingRef.current = true;
    setQuery("");
    setSelectedOptions([]);
    setNewExerciseInput("");
    setNewExerciseWorkoutType(SECTION_TITLES[0]);
    setNewExerciseMetric(METRICS[0]);
    setShowAddExerciseView(false);
    onClose();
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
      sets: [{ id: `${uuidv4()}-set` }, { id: `${uuidv4()}-set` }, { id: `${uuidv4()}-set` }],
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
    });
    if (!parsed.success) {
      Alert.alert("Invalid exercise", "Enter an exercise name between 1 and 100 characters.");
      return;
    }
    void saveAndAdd(parsed.data);
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      presentationStyle="overFullScreen"
      onRequestClose={handleClose}
    >
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
        <Pressable style={styles.backdrop} onPress={handleClose}>
          <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
            <View style={styles.handle} />
            {showAddExerciseView ? (
              <View style={{ flex: 1 }}>
                <View style={styles.newExerciseHeader}>
                  <TouchableOpacity
                    disabled={isSaving}
                    onPress={() => {
                      setShowAddExerciseView(false);
                      setNewExerciseWorkoutType(SECTION_TITLES[0]);
                      setNewExerciseMetric(METRICS[0]);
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
                <ScrollView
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
                </ScrollView>
              </View>
            ) : (
              <>
                <View style={styles.header}>
                  <TouchableOpacity style={{ width: 50 }} onPress={() => setShowAddExerciseView(true)}>
                    <Entypo name="plus" size={20} color={Colors.accent.primary} />
                  </TouchableOpacity>

                  <ThemedText type="defaultSemiBold">ADD EXERCISE</ThemedText>
                  <TouchableOpacity onPress={handleClose} style={{ width: 50 }}>
                    <ThemedText style={styles.closeText}>CLOSE</ThemedText>
                  </TouchableOpacity>
                </View>

                <Input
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

                {isLoading ? <ThemedText style={{ color: Colors.icon }}>Loading saved exercises…</ThemedText> : null}
                {error ? (
                  <TouchableOpacity accessibilityRole="button" onPress={() => { void refetch(); }}>
                    <ThemedText style={{ color: Colors.error }}>Saved exercises couldn’t load. Tap to retry.</ThemedText>
                  </TouchableOpacity>
                ) : null}
                <SectionList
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
                    return (
                      <TouchableOpacity
                        style={[styles.row, isSelected && styles.selectedRow]}
                        onPress={() => handleToggleOption(item)}
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked: isSelected }}
                      >
                        <View style={{ flex: 1 }}>
                          <ThemedText>{item.name}</ThemedText>
                          {item.isSaved ? (
                            <ThemedText style={{ color: Colors.icon, fontSize: 12 }}>
                              {`Saved • ${METRIC_LABELS[item.metricType] ?? firstLetterToUpperCase(item.metricType)}`}
                            </ThemedText>
                          ) : null}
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
                  // An inline component function would remount the button on
                  // each active-workout timer update, interrupting presses.
                  ListEmptyComponent={(
                    <View
                      style={{
                        justifyContent: "center",
                        alignItems: "center",
                        gap: 10,
                      }}
                    >
                      <ThemedText style={{ color: Colors.icon }}>Exercise not listed</ThemedText>
                      <ThemedButton
                        title="CREATE EXERCISE"
                        onPress={() => {
                          setNewExerciseInput(query);
                          setShowAddExerciseView(true);
                          setQuery("");
                        }}
                      />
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
          </Pressable>
        </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
};

export default AddExerciseSheet;

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: "rgba(0,0,0,0.45)",
  },
  sheet: {
    height: "78%",
    backgroundColor: Colors.background.primary,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingTop: 12,
    paddingHorizontal: 20,
    borderTopWidth: 1,
    borderColor: Colors.inputBorder,
  },
  handle: {
    width: 42,
    height: 4,
    borderRadius: 999,
    backgroundColor: Colors.inputBorder,
    alignSelf: "center",
    marginBottom: 18,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 16,
  },

  closeText: {
    color: Colors.accent.primary,
    fontSize: Typography.size.xs,
    textAlign: "right",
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
