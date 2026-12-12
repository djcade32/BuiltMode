import { getAllowedMetricTypes } from "@/constants/exercises";
import { Border, Colors, Typography } from "@/constants/theme";
import { BUILD_TOUR_TARGETS } from "@/lib/tours/buildWorkoutTours";
import { getExerciseDetailsHref } from "@/lib/utils/exerciseRecordDisplay";
import { Exercise, ExerciseMetricType, ExerciseSet, ExerciseUnit } from "@/packages/shared/src";
import { Entypo, FontAwesome5, FontAwesome6, MaterialCommunityIcons, MaterialIcons } from "@expo/vector-icons";
import { TourTarget } from "@wrack/react-native-tour-guide";
import { useRouter } from "expo-router";
import { ReactNode, useMemo, useState } from "react";
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleProp,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  View,
  ViewStyle,
} from "react-native";
import { v4 as uuidv4 } from "uuid";
import { ThemedText } from "../themed-text";
import DropdownMenu, { DropdownMenuOption } from "../ui/DropdownMenu";
import ThemedButton from "../ui/ThemedButton";
import ChangeExerciseUnitSheet from "./ChangeExerciseUnitSheet";
import ChangeMetricTypeSheet from "./ChangeMetricTypeSheet";
import DistanceSetItem from "./exerciseSetItems/DistanceSetItem";
import DurationSetItem from "./exerciseSetItems/DurationSetItem";
import RepsOnlySetItem from "./exerciseSetItems/RepsOnlySetItem";
import WeightAndDistanceSetItem from "./exerciseSetItems/WeightAndDistanceSetItem";
import WeightAndRepsSetItem from "./exerciseSetItems/WeightAndRepsSetItem";
import RestTimerLabel from "./RestTimerLabel";

export type TransactionMetricTypes = "weight" | "reps" | "distanceMiles" | "durationSec";
export type SetUpdateTransaction = {
  setIndex: number;
  metric: TransactionMetricTypes;
  value: string;
};

type MaybeTourTargetProps = {
  id: string;
  enabled: boolean;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
};

// Tour target ids must be unique, so only one exercise card registers as a target.
// Every card gets the same wrapper View so layout is identical either way.
const MaybeTourTarget = ({ id, enabled, style, children }: MaybeTourTargetProps) =>
  enabled ? (
    <TourTarget id={id} style={style}>
      {children}
    </TourTarget>
  ) : (
    <View style={style}>{children}</View>
  );

type Props = {
  exercise: Exercise;
  supersetLabel?: string;
  onConfigureRest?: () => void;
  onCreateSuperset?: (exercise: Exercise) => void;
  /** Marks this card's controls as targets for the Build Workout tour. */
  isTourTarget?: boolean;
  onAddSet: (id: string, set: ExerciseSet) => void;
  onDeleteSet: (exerciseId: string, setId: string) => void;
  onEditSet: (exerciseId: string, setId: string, set: ExerciseSet) => void;
  onDeleteExercise?: (exercise: Exercise) => void;
  onChangeMetricType?: (exerciseId: string, metricType: ExerciseMetricType) => void;
  onChangeExerciseUnit?: (exerciseId: string, exerciseUnit: ExerciseUnit) => void;
  onChangeExerciseNotes?: (exerciseId: string, notes: string) => void;
  onExerciseInputFocus?: () => void;
  onExerciseInputBlur?: () => void;
};

const BuildExerciseItem = ({
  exercise,
  supersetLabel,
  onConfigureRest,
  onCreateSuperset,
  isTourTarget = false,
  onDeleteExercise,
  onAddSet,
  onDeleteSet,
  onEditSet,
  onChangeMetricType,
  onChangeExerciseUnit,
  onChangeExerciseNotes,
  onExerciseInputFocus,
  onExerciseInputBlur,
}: Props) => {
  const { id, name, metricType, sets, notes, units } = exercise;
  const router = useRouter();
  const exerciseDetailsHref = getExerciseDetailsHref(exercise);

  const [isMetricSheetVisible, setIsMetricSheetVisible] = useState(false);
  const [isUnitSheetVisible, setIsUnitSheetVisible] = useState(false);
  const [isNotesSheetVisible, setIsNotesSheetVisible] = useState(false);
  const [draftNotes, setDraftNotes] = useState(notes ?? "");
  const [setUpdateTransactions, setSetUpdateTransactions] = useState<SetUpdateTransaction[] | null>(null);

  const hasNotes = Boolean(notes?.trim());
  const canChangeUnit = metricType === "weight_reps" || metricType === "distance" || metricType === "weight_distance";
  const allowedMetricTypes = getAllowedMetricTypes(exercise);
  const canChangeMetric = allowedMetricTypes.some((type) => type !== metricType);

  const openNotesSheet = () => {
    setDraftNotes(notes ?? "");
    setIsNotesSheetVisible(true);
  };

  const closeNotesSheet = () => {
    setDraftNotes(notes ?? "");
    setIsNotesSheetVisible(false);
  };

  const handleSaveNotes = () => {
    onChangeExerciseNotes?.(id, draftNotes.trim());
    setIsNotesSheetVisible(false);
  };

  const handleClearNotes = () => {
    setDraftNotes("");
    onChangeExerciseNotes?.(id, "");
    setIsNotesSheetVisible(false);
  };

  const dropDownOptions: DropdownMenuOption[] = useMemo(() => {
    const options: DropdownMenuOption[] = [
      ...(onConfigureRest
        ? [
            {
              text: "Rest Timer",
              onSelect: onConfigureRest,
              icon: <MaterialCommunityIcons name="timer-outline" size={14} color={Colors.icon} />,
            },
          ]
        : []),
      {
        onSelect: openNotesSheet,
        text: hasNotes ? "Edit Note" : "Add Note",
        icon: <FontAwesome5 name="sticky-note" size={10} color={Colors.icon} />,
      },
      {
        onSelect: () => setIsMetricSheetVisible(true),
        text: "Change Metric",
        icon: <FontAwesome6 name="table-list" size={10} color={Colors.icon} />,
      },
      {
        onSelect: () => setIsUnitSheetVisible(true),
        text: "Change Unit",
        icon: <FontAwesome6 name="ruler" size={10} color={Colors.icon} />,
      },
      {
        onSelect: () => onDeleteExercise?.(exercise),
        text: "Delete Exercise",
        icon: <FontAwesome6 name="trash" size={10} color={Colors.error} />,
        menuOptionCustomStyles: { optionText: { color: Colors.error } },
      },
    ];
    if (!exercise.supersetId && onCreateSuperset) {
      options.splice(options.length - 1, 0, {
        text: "Create Superset",
        onSelect: () => onCreateSuperset(exercise),
        icon: <MaterialIcons name="link" size={14} color={Colors.icon} />,
      });
    }
    return options.filter(
      (option) =>
        (canChangeUnit || option.text !== "Change Unit") && (canChangeMetric || option.text !== "Change Metric"),
    );
  }, [hasNotes, notes, onDeleteExercise, exercise, canChangeUnit, canChangeMetric, onCreateSuperset, onConfigureRest]);

  const handleAddSet = () => {
    const setId = `${uuidv4()}-set`;

    const set: ExerciseSet = {
      id: setId,
    };

    onAddSet(id, set);
  };

  const handleChangeMetricType = (nextMetricType: ExerciseMetricType) => {
    if (nextMetricType === metricType) return;

    onChangeMetricType?.(id, nextMetricType);
  };

  const handleChangeExerciseUnit = (exerciseUnit: ExerciseUnit) => {
    if (exerciseUnit === units) return;
    onChangeExerciseUnit?.(id, exerciseUnit);
  };

  const setCallToActionText = () => {
    switch (metricType) {
      case "weight_reps":
      case "weight_distance":
      case "calories":
      case "time":
        return "ADD SET";
      case "reps_only":
      case "duration":
        return "ADD ROUND";
      case "distance":
        return "ADD ATTEMPT";
      default:
        return "ADD SET";
    }
  };

  const renderSetItem = (set: ExerciseSet, index: number) => {
    const setIndex = index + 1;

    switch (metricType) {
      case "weight_reps":
        return (
          <WeightAndRepsSetItem
            key={set.id}
            set={set}
            exerciseId={id}
            setIndex={setIndex}
            onDeleteSet={exercise.supersetId ? undefined : onDeleteSet}
            onEditSet={onEditSet}
            onFocus={onExerciseInputFocus}
            onBlur={onExerciseInputBlur}
            exercise={exercise}
            setUpdateTransactions={setUpdateTransactions}
            setSetUpdateTransactions={setSetUpdateTransactions}
          />
        );

      case "weight_distance":
        return (
          <WeightAndDistanceSetItem
            key={set.id}
            set={set}
            exerciseId={id}
            setIndex={setIndex}
            onDeleteSet={exercise.supersetId ? undefined : onDeleteSet}
            onEditSet={onEditSet}
            onFocus={onExerciseInputFocus}
            onBlur={onExerciseInputBlur}
            exercise={exercise}
            setUpdateTransactions={setUpdateTransactions}
            setSetUpdateTransactions={setSetUpdateTransactions}
          />
        );

      case "distance":
        return (
          <DistanceSetItem
            key={set.id}
            set={set}
            setIndex={setIndex}
            onDeleteSet={exercise.supersetId ? undefined : onDeleteSet}
            onEditSet={onEditSet}
            exerciseId={id}
            onFocus={onExerciseInputFocus}
            onBlur={onExerciseInputBlur}
            exercise={exercise}
            setUpdateTransactions={setUpdateTransactions}
            setSetUpdateTransactions={setSetUpdateTransactions}
          />
        );

      case "reps_only":
        return (
          <RepsOnlySetItem
            key={set.id}
            set={set}
            exerciseId={exercise.id}
            setIndex={setIndex}
            onDeleteSet={exercise.supersetId ? undefined : onDeleteSet}
            onEditSet={onEditSet}
            onFocus={onExerciseInputFocus}
            onBlur={onExerciseInputBlur}
            exercise={exercise}
            setUpdateTransactions={setUpdateTransactions}
            setSetUpdateTransactions={setSetUpdateTransactions}
          />
        );

      case "duration":
        return (
          <DurationSetItem
            key={set.id}
            set={set}
            setIndex={setIndex}
            onDeleteSet={exercise.supersetId ? undefined : onDeleteSet}
            onEditSet={onEditSet}
            exerciseId={id}
            onFocus={onExerciseInputFocus}
            onBlur={onExerciseInputBlur}
            exercise={exercise}
            setUpdateTransactions={setUpdateTransactions}
            setSetUpdateTransactions={setSetUpdateTransactions}
          />
        );

      default:
        return null;
    }
  };

  return (
    <>
      <View style={styles.container}>
        <View style={styles.headerContainer}>
          <View style={styles.titleContainer}>
            <View style={styles.exerciseNameRow}>
              {supersetLabel && <ThemedText style={{ color: Colors.accent.primary }}>{supersetLabel}</ThemedText>}
              <TouchableOpacity
                style={styles.nameButton}
                activeOpacity={0.7}
                disabled={!exerciseDetailsHref}
                onPress={() => exerciseDetailsHref && router.push(exerciseDetailsHref)}
                accessibilityRole="button"
                accessibilityLabel={`View ${name} records`}
              >
                <ThemedText style={styles.name}>{name}</ThemedText>
              </TouchableOpacity>

              {hasNotes ? (
                <TouchableOpacity activeOpacity={0.8} onPress={openNotesSheet}>
                  <FontAwesome5 name="sticky-note" size={12} color={Colors.accent.primary} />
                </TouchableOpacity>
              ) : null}
            </View>

            {!exercise.supersetId && <RestTimerLabel seconds={exercise.restSeconds} />}
            <ThemedText style={styles.metricLabel}>{metricType.replace("_", " ").toUpperCase()}</ThemedText>
          </View>

          <MaybeTourTarget
            id={BUILD_TOUR_TARGETS.exerciseMenu}
            enabled={isTourTarget}
            style={styles.dropdownContainer}
          >
            <DropdownMenu
              renderTriggerItem={<MaterialIcons name="more-horiz" size={22} color={Colors.icon} />}
              options={dropDownOptions}
              menuOptionsCustomStyles={{ optionsContainer: { width: 160 } }}
            />
          </MaybeTourTarget>
        </View>

        {hasNotes ? (
          <TouchableOpacity activeOpacity={0.85} style={styles.notePreviewCard} onPress={openNotesSheet}>
            <View style={styles.notePreviewIcon}>
              <FontAwesome5 name="sticky-note" size={11} color={Colors.accent.primary} />
            </View>

            <ThemedText style={styles.notePreviewText} numberOfLines={3}>
              {notes}
            </ThemedText>
          </TouchableOpacity>
        ) : null}

        <MaybeTourTarget
          id={BUILD_TOUR_TARGETS.exerciseSets}
          enabled={isTourTarget}
          style={styles.exerciseSetsContainer}
        >
          {sets.map((set, index) => renderSetItem(set, index))}
        </MaybeTourTarget>

        {!exercise.supersetId && (
          <MaybeTourTarget id={BUILD_TOUR_TARGETS.addSet} enabled={isTourTarget} style={styles.addSetTourTarget}>
            <TouchableOpacity style={styles.addSetButtonContainer} onPress={handleAddSet}>
              <Entypo name="plus" size={14} color={Colors.icon} />
              <ThemedText style={styles.addSetButtonText}>{setCallToActionText()}</ThemedText>
            </TouchableOpacity>
          </MaybeTourTarget>
        )}
      </View>
      <ChangeMetricTypeSheet
        visible={isMetricSheetVisible}
        exerciseName={name}
        currentMetricType={metricType}
        allowedMetricTypes={allowedMetricTypes}
        onClose={() => setIsMetricSheetVisible(false)}
        onSelectMetricType={handleChangeMetricType}
      />
      {canChangeUnit && (
        <ChangeExerciseUnitSheet
          visible={isUnitSheetVisible}
          metricType={exercise.metricType}
          currentUnit={exercise.units}
          currentDistanceUnit={exercise.distanceUnit}
          exerciseName={exercise.name}
          onClose={() => setIsUnitSheetVisible(false)}
          onSelectUnit={handleChangeExerciseUnit}
        />
      )}
      <Modal
        visible={isNotesSheetVisible}
        transparent
        animationType="slide"
        presentationStyle="overFullScreen"
        onRequestClose={closeNotesSheet}
      >
        <View style={styles.modalRoot}>
          <Pressable style={styles.backdrop} onPress={closeNotesSheet} />

          <KeyboardAvoidingView
            pointerEvents="box-none"
            style={styles.keyboardAvoidingSheetContainer}
            behavior="padding"
            keyboardVerticalOffset={0}
          >
            <View style={styles.sheet}>
              <View style={styles.handle} />

              <View style={styles.sheetHeader}>
                <View style={{ width: 50 }} />

                <ThemedText type="defaultSemiBold" style={styles.sheetHeaderTitle}>
                  {hasNotes ? "EDIT NOTE" : "ADD NOTE"}
                </ThemedText>

                <TouchableOpacity onPress={closeNotesSheet} style={{ width: 50 }}>
                  <ThemedText style={styles.closeText}>CLOSE</ThemedText>
                </TouchableOpacity>
              </View>

              <ScrollView
                style={styles.sheetScrollView}
                contentContainerStyle={styles.sheetScrollContent}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
              >
                <View style={styles.exerciseContextCard}>
                  <View style={{ flex: 1 }}>
                    <ThemedText style={styles.exerciseContextLabel}>EXERCISE</ThemedText>
                    <ThemedText style={styles.exerciseContextName} numberOfLines={1}>
                      {name}
                    </ThemedText>
                  </View>
                </View>

                <View style={styles.noteInputSection}>
                  <ThemedText style={styles.noteSectionSubtitle}>NOTE</ThemedText>

                  <TextInput
                    autoFocus={Platform.OS === "ios"}
                    value={draftNotes}
                    onChangeText={setDraftNotes}
                    placeholder="Add cues, form reminders, warm-up notes, or anything you want to remember next time."
                    placeholderTextColor={Colors.icon}
                    multiline
                    textAlignVertical="top"
                    style={styles.notesInput}
                  />
                </View>

                <View style={styles.sheetActions}>
                  {hasNotes ? (
                    <TouchableOpacity
                      activeOpacity={0.85}
                      style={styles.clearNoteButton}
                      onPress={handleClearNotes}
                    >
                      <ThemedText style={styles.clearNoteButtonText}>CLEAR</ThemedText>
                    </TouchableOpacity>
                  ) : null}

                  <View style={{ flex: 1 }}>
                    <ThemedButton title="SAVE NOTE" onPress={handleSaveNotes} />
                  </View>
                </View>
              </ScrollView>
            </View>
          </KeyboardAvoidingView>
        </View>
      </Modal>
    </>
  );
};

export default BuildExerciseItem;

const styles = StyleSheet.create({
  container: {
    backgroundColor: Colors.background.secondary,
    padding: 16,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
    borderRadius: Border.radius.md,
    zIndex: 100,
  },

  headerContainer: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 10,
    alignItems: "center",
  },

  titleContainer: {
    flex: 1,
    gap: 5,
    paddingRight: 12,
  },

  exerciseNameRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingRight: 16,
  },

  nameButton: {
    flexShrink: 1,
  },

  name: {
    fontFamily: Typography.family.primary.bold,
  },

  metricLabel: {
    fontSize: 10,
    letterSpacing: 1,
    color: Colors.icon,
    fontFamily: Typography.family.primary.semibold,
  },

  dropdownContainer: {
    flexDirection: "row",
    gap: 5,
    alignItems: "center",
  },

  notePreviewCard: {
    flexDirection: "row",
    gap: 10,
    padding: 12,
    borderRadius: Border.radius.md,
    backgroundColor: "rgba(198, 163, 74, 0.08)",
    borderWidth: 1,
    borderColor: "rgba(198, 163, 74, 0.18)",
    marginBottom: 14,
  },

  notePreviewIcon: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: "rgba(198, 163, 74, 0.12)",
    alignItems: "center",
    justifyContent: "center",
  },

  notePreviewText: {
    flex: 1,
    color: Colors.icon,
    fontFamily: Typography.family.primary.medium,
    fontSize: 13,
    lineHeight: 20,
  },

  exerciseSetsContainer: {
    gap: 8,
    marginBottom: 12,
  },

  // Border radius here shapes the tour spotlight to match the button.
  addSetTourTarget: {
    borderRadius: Border.radius.md,
  },

  addSetButtonContainer: {
    flexDirection: "row",
    gap: 5,
    backgroundColor: Colors.input,
    borderWidth: 1,
    borderColor: Colors.inputBorder,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 10,
    borderRadius: Border.radius.md,
  },

  addSetButtonText: {
    color: Colors.icon,
    fontFamily: Typography.family.primary.semibold,
    fontSize: 12,
  },

  modalRoot: {
    flex: 1,
    justifyContent: "flex-end",
  },

  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "rgba(0,0,0,0.45)",
  },

  keyboardAvoidingSheetContainer: {
    flex: 1,
    justifyContent: "flex-end",
  },

  sheet: {
    maxHeight: "88%",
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

  sheetHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 16,
  },

  sheetHeaderTitle: {
    textAlign: "center",
  },

  closeText: {
    color: Colors.accent.primary,
    fontSize: Typography.size.xs,
    textAlign: "right",
  },

  sheetScrollView: {
    maxHeight: "100%",
  },

  sheetScrollContent: {
    paddingBottom: 24,
  },

  exerciseContextCard: {
    minHeight: 62,
    paddingVertical: 14,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
    borderRadius: Border.radius.md,
    backgroundColor: Colors.background.secondary,
    marginBottom: 18,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },

  exerciseContextLabel: {
    color: Colors.icon,
    fontSize: 10,
    fontFamily: Typography.family.primary.semibold,
    letterSpacing: 1.5,
    marginBottom: 3,
  },

  exerciseContextName: {
    fontFamily: Typography.family.primary.bold,
    fontSize: 14,
  },

  noteInputSection: {
    marginBottom: 18,
  },

  noteSectionSubtitle: {
    color: Colors.icon,
    fontSize: 12,
    fontFamily: Typography.family.primary.semibold,
    letterSpacing: 1.8,
    marginBottom: 12,
  },

  notesInput: {
    minHeight: 170,
    maxHeight: 240,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
    borderRadius: Border.radius.md,
    backgroundColor: Colors.background.secondary,
    paddingVertical: 14,
    paddingHorizontal: 14,
    color: "#FFFFFF",
    fontFamily: Typography.family.primary.medium,
    fontSize: 14,
    lineHeight: 21,
  },

  sheetActions: {
    flexDirection: "row",
    gap: 12,
    paddingTop: 2,
    paddingBottom: 10,
  },

  clearNoteButton: {
    minWidth: 92,
    minHeight: 52,
    paddingHorizontal: 18,
    borderRadius: Border.radius.md,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
    backgroundColor: Colors.background.secondary,
    alignItems: "center",
    justifyContent: "center",
  },

  clearNoteButtonText: {
    color: Colors.gray,
    fontFamily: Typography.family.primary.bold,
    fontSize: 13,
    letterSpacing: 1.2,
  },
});
