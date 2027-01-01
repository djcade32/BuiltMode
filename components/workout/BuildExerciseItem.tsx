import { getAllowedMetricTypes } from "@/constants/exercises";
import { Border, Colors, Typography } from "@/constants/theme";
import type { Workout } from "@/functions/src/types/workout";
import { BUILD_TOUR_TARGETS } from "@/lib/tours/buildWorkoutTours";
import { getExerciseDetailsHref } from "@/lib/utils/exerciseRecordDisplay";
import { canUseLastSet, getLastSet, type LastSet } from "@/lib/utils/lastSession";
import { Exercise, ExerciseMetricType, ExerciseSet, ExerciseUnit, RepRange } from "@/packages/shared/src";
import { countsReps } from "@/packages/shared/src/utils/exerciseUnits";
import { Entypo, FontAwesome5, FontAwesome6, MaterialCommunityIcons, MaterialIcons } from "@expo/vector-icons";
import { TourTarget } from "@wrack/react-native-tour-guide";
import { useRouter } from "expo-router";
import { ReactNode, useMemo, useState } from "react";
import { StyleProp, StyleSheet, TouchableOpacity, View, ViewStyle } from "react-native";
import { v4 as uuidv4 } from "uuid";
import { ThemedText } from "../themed-text";
import DropdownMenu, { DropdownMenuOption } from "../ui/DropdownMenu";
import ChangeExerciseUnitSheet from "./ChangeExerciseUnitSheet";
import ChangeMetricTypeSheet from "./ChangeMetricTypeSheet";
import ExerciseNoteSheet from "./ExerciseNoteSheet";
import CompletionSetItem from "./exerciseSetItems/CompletionSetItem";
import DistanceSetItem from "./exerciseSetItems/DistanceSetItem";
import DurationSetItem from "./exerciseSetItems/DurationSetItem";
import RepsOnlySetItem from "./exerciseSetItems/RepsOnlySetItem";
import WeightAndDistanceSetItem from "./exerciseSetItems/WeightAndDistanceSetItem";
import WeightAndRepsSetItem from "./exerciseSetItems/WeightAndRepsSetItem";
import RepRangeSheet from "./RepRangeSheet";
import RestTimerLabel from "./RestTimerLabel";
import SetRow from "./SetRow";
import SetTableHeader, { getSetLabel } from "./SetTableHeader";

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
  /** The latest workouts with this exercise, newest first. Missing until they load. */
  lastWorkouts?: Workout[];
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
  onChangeRepRange?: (exerciseId: string, repRange: RepRange | undefined) => void;
  onExerciseInputFocus?: () => void;
  onExerciseInputBlur?: () => void;
};

const BuildExerciseItem = ({
  exercise,
  lastWorkouts,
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
  onChangeRepRange,
  onExerciseInputFocus,
  onExerciseInputBlur,
}: Props) => {
  const { id, name, metricType, sets, notes, units, repRange } = exercise;
  const router = useRouter();
  const exerciseDetailsHref = getExerciseDetailsHref(exercise);

  const [isMetricSheetVisible, setIsMetricSheetVisible] = useState(false);
  const [isUnitSheetVisible, setIsUnitSheetVisible] = useState(false);
  const [isRepRangeSheetVisible, setIsRepRangeSheetVisible] = useState(false);
  const [isNotesSheetVisible, setIsNotesSheetVisible] = useState(false);
  const [setUpdateTransactions, setSetUpdateTransactions] = useState<SetUpdateTransaction[] | null>(null);

  const hasNotes = Boolean(notes?.trim());
  const canChangeUnit =
    metricType === "weight_reps" || metricType === "distance" || metricType === "weight_distance";
  const allowedMetricTypes = getAllowedMetricTypes(exercise);
  const isCompletionOnly = metricType === "completion";
  const canChangeMetric = !isCompletionOnly && allowedMetricTypes.some((type) => type !== metricType);

  const lastSets = useMemo(
    () =>
      sets.map((_, setIndex) => {
        const lastSet = lastWorkouts ? getLastSet(lastWorkouts, exercise, setIndex) : null;
        if (!exercise.repRange || !lastSet?.values) return lastSet;
        // The range takes the place of planned reps, so only last time's weight can be used.
        const { reps: _reps, ...values } = lastSet.values;
        return { ...lastSet, values };
      }),
    [lastWorkouts, exercise, sets],
  );

  const openNotesSheet = () => setIsNotesSheetVisible(true);
  const openRepRangeSheet = () => setIsRepRangeSheetVisible(true);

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
      ...(countsReps(metricType)
        ? [
            {
              text: "Rep Range",
              onSelect: openRepRangeSheet,
              icon: <MaterialCommunityIcons name="target" size={14} color={Colors.icon} />,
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
  }, [hasNotes, onDeleteExercise, exercise, metricType, canChangeUnit, canChangeMetric, onCreateSuperset, onConfigureRest]);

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

  /** Works like typing the numbers in, so sets below that haven't been changed are filled in too. */
  const handleUseLastSet = (set: ExerciseSet, setIndex: number, values: NonNullable<LastSet["values"]>) => {
    const updates = Object.entries(values).map(([metric, value]) => ({
      setIndex,
      metric: metric as TransactionMetricTypes,
      value: String(value),
    }));

    setSetUpdateTransactions((current) => [
      ...updates,
      ...(current ?? []).filter((item) => item.setIndex !== setIndex || !(item.metric in values)),
    ]);
    onEditSet(id, set.id, { ...set, ...values });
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
            onEditRepRange={openRepRangeSheet}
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
            onEditRepRange={openRepRangeSheet}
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

      case "completion":
        return <CompletionSetItem key={set.id} hint="No sets or reps. Just finish it." />;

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
            <ThemedText style={styles.metricLabel}>
              {isCompletionOnly ? "COMPLETION ONLY" : metricType.replace("_", " ").toUpperCase()}
            </ThemedText>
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
          {!isCompletionOnly && <SetTableHeader exercise={exercise} />}
          {sets.map((set, index) => {
            if (isCompletionOnly) return renderSetItem(set, index);

            const lastSet = lastSets[index];
            const values = lastSet && canUseLastSet(lastSet, set) ? lastSet.values : null;

            return (
              <SetRow
                key={set.id}
                setLabel={getSetLabel(metricType)}
                setNumber={index + 1}
                lastSet={lastSet}
                onUseLastSet={values ? () => handleUseLastSet(set, index + 1, values) : undefined}
                style={styles.setRow}
              >
                {renderSetItem(set, index)}
              </SetRow>
            );
          })}
        </MaybeTourTarget>

        {!exercise.supersetId && !isCompletionOnly && (
          <MaybeTourTarget id={BUILD_TOUR_TARGETS.addSet} enabled={isTourTarget} style={styles.addSetTourTarget}>
            <TouchableOpacity style={styles.addSetButtonContainer} onPress={handleAddSet}>
              <Entypo name="plus" size={14} color={Colors.icon} />
              <ThemedText style={styles.addSetButtonText}>{setCallToActionText()}</ThemedText>
            </TouchableOpacity>
          </MaybeTourTarget>
        )}
      </View>
      {isMetricSheetVisible && (
        <ChangeMetricTypeSheet
          exerciseName={name}
          currentMetricType={metricType}
          allowedMetricTypes={allowedMetricTypes}
          onClose={() => setIsMetricSheetVisible(false)}
          onSelectMetricType={handleChangeMetricType}
        />
      )}
      {canChangeUnit && isUnitSheetVisible && (
        <ChangeExerciseUnitSheet
          metricType={exercise.metricType}
          currentUnit={exercise.units}
          currentDistanceUnit={exercise.distanceUnit}
          exerciseName={exercise.name}
          onClose={() => setIsUnitSheetVisible(false)}
          onSelectUnit={handleChangeExerciseUnit}
        />
      )}
      {isRepRangeSheetVisible && (
        <RepRangeSheet
          exerciseName={name}
          repRange={repRange}
          onClose={() => setIsRepRangeSheetVisible(false)}
          onSave={(range) => onChangeRepRange?.(id, range)}
        />
      )}
      {isNotesSheetVisible && (
        <ExerciseNoteSheet
          name={name}
          initialValue={notes ?? ""}
          onClose={() => setIsNotesSheetVisible(false)}
          onSave={(note) => onChangeExerciseNotes?.(id, note)}
        />
      )}
    </>
  );
};

export default BuildExerciseItem;

const styles = StyleSheet.create({
  container: {
    backgroundColor: Colors.background.secondary,
    padding: 12,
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

  setRow: {
    backgroundColor: "#1f222888",
    borderRadius: Border.radius.md,
    padding: 12,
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
});
