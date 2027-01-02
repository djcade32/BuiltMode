import { getAllowedMetricTypes } from "@/constants/exercises";
import { Border, Colors, Typography } from "@/constants/theme";
import type { Workout } from "@/functions/src/types/workout";
import { ACTIVE_WORKOUT_TOUR_TARGETS } from "@/lib/tours/activeWorkoutTours";
import { getExerciseDetailsHref } from "@/lib/utils/exerciseRecordDisplay";
import { canUseLastSet, getLastSet, type LastSet } from "@/lib/utils/lastSession";
import { changeRepRangeInWorkout, fillLastReps, formatRepRange } from "@/lib/utils/repRange";
import { isRunOnSet, isTrackedRun, type ActiveRun } from "@/lib/utils/runTracker";
import { getCurrentSetIndex } from "@/lib/utils/workoutProgression";
import { Exercise, ExerciseMetricType, ExerciseSet, ExerciseUnit, RepRange } from "@/packages/shared/src";
import { countsReps } from "@/packages/shared/src/utils/exerciseUnits";
import { startRun } from "@/services/run-location-service";
import { useUserStore } from "@/stores/user-store";
import { useWorkoutStore } from "@/stores/workout-store";
import { Entypo, FontAwesome5, FontAwesome6, MaterialCommunityIcons, MaterialIcons } from "@expo/vector-icons";
import { TourTarget } from "@wrack/react-native-tour-guide";
import { useRouter } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, StyleSheet, TouchableOpacity, View } from "react-native";
import Animated, { useAnimatedStyle, withTiming } from "react-native-reanimated";
import { v4 as uuidv4 } from "uuid";
import { ThemedText } from "../themed-text";
import DropdownMenu, { DropdownMenuOption } from "../ui/DropdownMenu";
import ThemedButton from "../ui/ThemedButton";
import ChangeExerciseUnitSheet from "./ChangeExerciseUnitSheet";
import ChangeMetricTypeSheet from "./ChangeMetricTypeSheet";
import CompletionSetItem from "./exerciseSetItems/CompletionSetItem";
import ActiveDistanceSetItem from "./exerciseSetItems/ActiveDistanceSetItem";
import DurationSetItem from "./exerciseSetItems/DurationSetItem";
import RepsOnlySetItem from "./exerciseSetItems/RepsOnlySetItem";
import WeightAndDistanceSetItem from "./exerciseSetItems/WeightAndDistanceSetItem";
import WeightAndRepsSetItem from "./exerciseSetItems/WeightAndRepsSetItem";
import RepRangeSheet from "./RepRangeSheet";
import RestTimerLabel from "./RestTimerLabel";
import SetRow from "./SetRow";
import SetTableHeader, { getSetLabel } from "./SetTableHeader";

type ExerciseSetItemProps = {
  exerciseId: string;
  set: ExerciseSet;
  index: number;
  isActive: boolean;
  type: ExerciseMetricType;
  completedSets: ExerciseSet[];
  exercise: Exercise;
  onEditSet: (exerciseId: string, setId: string, set: ExerciseSet) => void;
  onDeleteSet?: (exerciseId: string, setId: string) => void;
  lastSet: LastSet | null;
  onUseLastSet?: () => void;
  showsRunTracker: boolean;
  run: ActiveRun | null;
  onEnterManually?: () => void;
};

const ExerciseSetItem = ({
  set,
  index,
  isActive,
  type,
  completedSets,
  exerciseId,
  exercise,
  onEditSet,
  onDeleteSet,
  lastSet,
  onUseLastSet,
  showsRunTracker,
  run,
  onEnterManually,
}: ExerciseSetItemProps) => {
  const isCompleted = useMemo(() => {
    return completedSets.some((completedSet) => completedSet.id === set.id);
  }, [completedSets]);

  const animatedStyle = useAnimatedStyle(() => {
    return {
      transform: [{ scale: withTiming(isActive || isCompleted ? 1 : 0.98, { duration: 180 }) }],
    };
  }, [isActive, isCompleted]);

  const content = () => {
    if (type === "weight_reps") {
      return (
        <WeightAndRepsSetItem
          key={set.id}
          set={set}
          exerciseId={exerciseId}
          setIndex={index}
          onEditSet={onEditSet}
          isActive={isActive}
          onDeleteSet={onDeleteSet}
          exercise={exercise}
          cascade={false}
          usedForBuilding={false}
        />
      );
    } else if (type === "weight_distance") {
      return (
        <WeightAndDistanceSetItem
          key={set.id}
          set={set}
          exerciseId={exerciseId}
          setIndex={index}
          onEditSet={onEditSet}
          isActive={isActive}
          onDeleteSet={onDeleteSet}
          exercise={exercise}
          cascade={false}
          usedForBuilding={false}
        />
      );
    } else if (type === "distance") {
      return (
        <ActiveDistanceSetItem
          exercise={exercise}
          set={set}
          setNumber={index}
          isActive={isActive}
          isCompleted={isCompleted}
          showsRunTracker={showsRunTracker}
          run={run}
          onEnterManually={onEnterManually}
          lastSet={lastSet}
          onUseLastSet={onUseLastSet}
          onEditSet={onEditSet}
          onDeleteSet={onDeleteSet}
        />
      );
    } else if (type === "duration") {
      return (
        <DurationSetItem
          key={set.id}
          set={set}
          setIndex={index}
          onEditSet={onEditSet}
          exerciseId={exerciseId}
          isActive={isActive}
          onDeleteSet={onDeleteSet}
          exercise={exercise}
          cascade={false}
          usedForBuilding={false}
        />
      );
    } else if (type === "reps_only") {
      return (
        <RepsOnlySetItem
          key={set.id}
          set={set}
          setIndex={index}
          onEditSet={onEditSet}
          exerciseId={exerciseId}
          isActive={isActive}
          onDeleteSet={onDeleteSet}
          exercise={exercise}
          cascade={false}
          usedForBuilding={false}
        />
      );
    } else if (type === "completion") {
      return (
        <CompletionSetItem
          isCompleted={isCompleted}
          hint="Tap Finish Activity when you’re done."
          containerStyle={{ padding: 0, backgroundColor: "transparent" }}
        />
      );
    }
  };

  return (
    <Animated.View
      style={[
        styles.exerciseSetContainer,
        animatedStyle,
        isCompleted
          ? { backgroundColor: Colors.background.primary }
          : {
              borderColor: isActive ? "#c6a34a50" : "transparent",
              backgroundColor: isActive ? "#c6a34a0c" : Colors.input,
            },
      ]}
    >
      {type === "completion" || type === "distance" ? (
        content()
      ) : (
        <SetRow
          setLabel={getSetLabel(type)}
          setNumber={index}
          lastSet={lastSet}
          onUseLastSet={onUseLastSet}
          isActive={isActive}
          isCompleted={isCompleted}
        >
          {content()}
        </SetRow>
      )}
    </Animated.View>
  );
};

type Props = {
  exercise: Exercise;
  index: number;
  /** The latest workouts with this exercise, newest first. Missing until they load. */
  lastWorkouts?: Workout[];
  supersetLabel?: string;
  onConfigureRest?: () => void;
  onCreateSuperset?: () => void;
  onAddRound?: () => void;
  onDeleteExercise: (exerciseId: string) => void;
  onChangeMetricType: (exerciseId: string, metricType: ExerciseMetricType) => void;
  onChangeExerciseUnit: (exerciseId: string, exerciseUnit: ExerciseUnit) => void;
  setIsNotesSheetVisible: React.Dispatch<React.SetStateAction<boolean>>;
  scrollToTop: () => void;
};

const CurrentWorkoutCard = ({
  exercise,
  index,
  lastWorkouts,
  supersetLabel,
  onConfigureRest,
  onCreateSuperset,
  onAddRound,
  onDeleteExercise,
  onChangeMetricType,
  setIsNotesSheetVisible,
  onChangeExerciseUnit,
  scrollToTop,
}: Props) => {
  const { updateWorkout, activeWorkoutDraft, updateWorkoutProgress, completeCurrentSet, workoutProgress, durationSetTimer, activeRun } =
    useWorkoutStore();
  const { user } = useUserStore();

  const { name, sets, metricType, notes, units, repRange } = exercise;
  const router = useRouter();
  const exerciseDetailsHref = getExerciseDetailsHref(exercise);

  const completedSets = workoutProgress?.[exercise.id]?.sets ?? [];
  const activeSetIndex = getCurrentSetIndex(exercise, workoutProgress);
  const [isMetricSheetVisible, setIsMetricSheetVisible] = useState(false);
  const [isUnitSheetVisible, setIsUnitSheetVisible] = useState(false);
  const [isRepRangeSheetVisible, setIsRepRangeSheetVisible] = useState(false);

  // Missing once every set is complete, so always read it with `?.` or after a check.
  const currentSet: ExerciseSet | undefined = useMemo(() => sets[activeSetIndex], [sets, activeSetIndex]);

  // A run is timed until it has a time, unless the user chose to type it in.
  const [manualRunSetId, setManualRunSetId] = useState<string | null>(null);
  const canTrackRun = Boolean(currentSet) && isTrackedRun(exercise);
  const currentRun = isRunOnSet(activeRun, exercise.id, currentSet?.id) ? activeRun : null;
  const showsRunTracker =
    canTrackRun && (currentRun !== null || (!currentSet?.durationSec && manualRunSetId !== currentSet?.id));

  const lastSets = useMemo(
    () => sets.map((_, setIndex) => (lastWorkouts ? getLastSet(lastWorkouts, exercise, setIndex) : null)),
    [lastWorkouts, exercise, sets],
  );

  const updateLatestExercise = useCallback(
    (change: (current: Exercise) => Exercise) => {
      // The rows below may have just changed this workout, so start from its latest version.
      const draft = useWorkoutStore.getState().activeWorkoutDraft;
      const current = draft?.exercises.find((item) => item.id === exercise.id);
      if (!draft || !current) return;

      const updated = change(current);
      if (updated === current) return;
      updateWorkout({
        sessionId: draft.sessionId,
        uid: draft.uid,
        exercises: draft.exercises.map((item) => (item.id === updated.id ? updated : item)),
      });
    },
    [exercise.id, updateWorkout],
  );

  useEffect(() => {
    updateLatestExercise((current) => fillLastReps(current, lastSets));
  }, [exercise, lastSets, updateLatestExercise]);

  const setLabel = getSetLabel(metricType);
  const hasNotes = Boolean(notes?.trim());
  const canChangeUnit = metricType === "weight_reps" || metricType === "distance" || metricType === "weight_distance";
  const allowedMetricTypes = getAllowedMetricTypes(exercise);
  const isCompletionOnly = metricType === "completion";
  const canChangeMetric = !isCompletionOnly && allowedMetricTypes.some((type) => type !== metricType);

  const handleChangeMetricType = useCallback(
    (exerciseId: string, metricType: ExerciseMetricType) => {
      if (exercise.supersetId) {
        onChangeMetricType(exerciseId, metricType);
        return;
      }
      const hasRun = activeRun?.exerciseId === exerciseId;
      if (hasRun || (workoutProgress && workoutProgress[exerciseId] && workoutProgress[exerciseId].sets.length > 0)) {
        return Alert.alert("Are You Sure?", "All exercise progress will be lost.", [
          {
            text: "Continue",
            onPress: () => onChangeMetricType(exerciseId, metricType),
            style: "destructive",
          },
          { text: "Cancel" },
        ]);
      }

      onChangeMetricType(exerciseId, metricType);
    },
    [onChangeMetricType, workoutProgress, exercise.supersetId, activeRun?.exerciseId],
  );

  const handleChangeExerciseUnit = (exerciseUnit: ExerciseUnit) => {
    if (exerciseUnit === units) return;
    onChangeExerciseUnit(exercise.id, exerciseUnit);
  };

  const handleChangeRepRange = (newRange: RepRange | undefined) => {
    const completedSetIds = completedSets.map((set) => set.id);
    updateLatestExercise((current) => changeRepRangeInWorkout(current, newRange, completedSetIds));
  };

  const handleCompleteSet = () => {
    if (!activeWorkoutDraft || !currentSet) return;

    const result = completeCurrentSet({
      workoutId: activeWorkoutDraft.sessionId,
      exerciseId: exercise.id,
      setId: currentSet.id,
    });

    if (!result.completedSet) {
      console.warn("Unable to complete the current workout set because the action was stale.", {
        workoutId: activeWorkoutDraft.sessionId,
        exerciseId: exercise.id,
        setId: currentSet.id,
      });
    }

    result.completedExercise && scrollToTop();
  };

  const handleReturnToRun = () => {
    setManualRunSetId(null);
    // A run that already has a time continues from it. Otherwise the timer waits for Start Run.
    if (currentSet?.durationSec) void startRun(exercise, currentSet.id);
  };

  const getSetCallToActionText = useCallback(() => {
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
  }, [metricType]);

  const handleOnEdit = (exerciseId: string, setId: string, updatedSet: ExerciseSet) => {
    if (!user?.uid || !activeWorkoutDraft) return;

    const updatedExercises = activeWorkoutDraft.exercises.map((e) => {
      if (e.id === exerciseId) {
        return {
          ...e,
          sets: e.sets.map((set) => (set.id === setId ? updatedSet : set)),
        };
      }
      return e;
    });

    updateWorkout({
      sessionId: activeWorkoutDraft.sessionId,
      uid: user.uid,
      exercises: updatedExercises,
    });
  };

  const getUseLastSetHandler = (set: ExerciseSet, lastSet: LastSet | null) => {
    // Changing the time while the set's own timer is counting would leave the two out of step.
    const isTimed = durationSetTimer?.exerciseId === exercise.id && durationSetTimer.setId === set.id;
    if (!lastSet || isTimed || !canUseLastSet(lastSet, set)) return undefined;
    return () => handleOnEdit(exercise.id, set.id, { ...set, ...lastSet.values });
  };

  const handleAddSet = (exerciseId: string) => {
    if (!user?.uid || !activeWorkoutDraft) return;

    if (exercise.supersetId) {
      onAddRound?.();
      return;
    }
    const setId = `${uuidv4()}-set`;

    const set: ExerciseSet = {
      id: setId,
    };

    const updatedExercises = activeWorkoutDraft.exercises.map((e) => {
      if (e.id === exerciseId) {
        return {
          ...e,
          sets: [...e.sets, set],
        };
      }
      return e;
    });

    updateWorkout({
      sessionId: activeWorkoutDraft.sessionId,
      uid: user.uid,
      exercises: updatedExercises,
    });

    workoutProgress &&
      workoutProgress[exerciseId] &&
      updateWorkoutProgress({
        exerciseId,
        sets: workoutProgress[exerciseId].sets,
        completed: false,
      });
  };

  const handleDeleteSet = (exerciseId: string, setId: string) => {
    if (exercise.supersetId) return;
    if (!user?.uid || !activeWorkoutDraft) return;

    const updatedExercises = activeWorkoutDraft.exercises.map((e) => {
      if (e.id === exerciseId) {
        return {
          ...e,
          sets: e.sets.filter((set) => setId !== set.id),
        };
      }

      return e;
    });

    updateWorkout({
      sessionId: activeWorkoutDraft.sessionId,
      uid: user.uid,
      exercises: updatedExercises,
    });

    if (!workoutProgress || !workoutProgress[exerciseId]) return null;

    const currentExercise = updatedExercises.find((e) => e.id === exerciseId);

    let updatedSets = workoutProgress[exerciseId].sets.filter((set) => set.id !== setId);
    const isCompleted = currentExercise?.sets.length === updatedSets.length;

    updateWorkoutProgress({
      exerciseId,
      sets: updatedSets,
      completed: isCompleted,
    });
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
      ...(countsReps(metricType)
        ? [
            {
              text: "Rep Range",
              onSelect: () => setIsRepRangeSheetVisible(true),
              icon: <MaterialCommunityIcons name="target" size={14} color={Colors.icon} />,
            },
          ]
        : []),
      {
        onSelect: () => setIsNotesSheetVisible(true),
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
    ];
    if (!exercise.supersetId && onCreateSuperset)
      options.push({
        text: "Create Superset",
        onSelect: onCreateSuperset,
        icon: <MaterialIcons name="link" size={14} color={Colors.icon} />,
      });
    options.push({
      onSelect: () => onDeleteExercise(exercise.id),
      text: "Delete Exercise",
      icon: <FontAwesome6 name="trash" size={10} color={Colors.error} />,
      menuOptionCustomStyles: { optionText: { color: Colors.error } },
    });
    return options.filter(
      (option) =>
        (canChangeUnit || option.text !== "Change Unit") && (canChangeMetric || option.text !== "Change Metric"),
    );
  }, [
    hasNotes,
    onConfigureRest,
    metricType,
    exercise.id,
    exercise.supersetId,
    onDeleteExercise,
    onCreateSuperset,
    canChangeUnit,
    canChangeMetric,
    setIsNotesSheetVisible,
  ]);

  if (!exercise) return null;

  return (
    <View style={styles.container}>
      <View style={styles.topSection}>
        {supersetLabel && (
          <View>
            <View style={styles.supersetHeader}>
              <MaterialIcons name="link" size={18} color={Colors.accent.primary} />
              <ThemedText style={styles.supersetHeaderText}>
                Superset {supersetLabel.replace(/\d+$/, "")} ·{" "}
                {activeSetIndex >= 0 ? `Round ${activeSetIndex + 1} of ${sets.length}` : "Exercise complete"}
              </ThemedText>
            </View>
            <RestTimerLabel seconds={exercise.supersetRestSeconds} isSuperset onPress={onConfigureRest} />
          </View>
        )}
        <View style={styles.headerContainer}>
          <View style={styles.listNumContainer}>
            <ThemedText style={styles.listNumText}>{supersetLabel ?? index}</ThemedText>
          </View>

          <ThemedText style={styles.currentText}>CURRENT</ThemedText>
          <View style={{ flexDirection: "row", gap: 10, alignItems: "center" }}>
            {!isCompletionOnly && (
              <ThemedText style={styles.setTrackerText}>
                {`${setLabel} ${activeSetIndex >= 0 ? activeSetIndex + 1 : sets.length}`} of{" "}
                {sets.length}
              </ThemedText>
            )}

            <DropdownMenu
              renderTriggerItem={<MaterialIcons name="more-horiz" size={22} color={Colors.icon} />}
              options={dropDownOptions}
              menuOptionsCustomStyles={{
                optionsContainer: { width: 140 },
              }}
              menuTriggerStyle={styles.iconContainer}
            />
          </View>
        </View>
      </View>

      <View style={styles.exercisesContainer}>
        <View style={{ gap: 10, paddingTop: 10 }}>
          <TouchableOpacity
            style={styles.nameButton}
            activeOpacity={0.7}
            disabled={!exerciseDetailsHref}
            onPress={() => exerciseDetailsHref && router.push(exerciseDetailsHref)}
            accessibilityRole="button"
            accessibilityLabel={`View ${name} records`}
          >
            <ThemedText style={styles.exerciseName}>{name}</ThemedText>
          </TouchableOpacity>
          {repRange && (
            <TouchableOpacity
              style={styles.repRange}
              activeOpacity={0.7}
              hitSlop={12}
              onPress={() => setIsRepRangeSheetVisible(true)}
              accessibilityRole="button"
              accessibilityLabel={`Aim for ${formatRepRange(repRange)} reps. Edit rep range`}
            >
              <MaterialCommunityIcons name="target" size={14} color={Colors.accent.primary} />
              <ThemedText style={styles.repRangeText}>
                Aim for: <ThemedText style={styles.repRangeValue}>{formatRepRange(repRange)} reps</ThemedText>
              </ThemedText>
            </TouchableOpacity>
          )}
          {!exercise.supersetId && <RestTimerLabel seconds={exercise.restSeconds} onPress={onConfigureRest} />}
          {hasNotes ? (
            <TouchableOpacity
              activeOpacity={0.85}
              style={styles.notePreviewCard}
              onPress={() => setIsNotesSheetVisible(true)}
            >
              <View style={styles.notePreviewIcon}>
                <FontAwesome5 name="sticky-note" size={11} color={Colors.accent.primary} />
              </View>

              <ThemedText style={styles.notePreviewText} numberOfLines={3}>
                {notes}
              </ThemedText>
            </TouchableOpacity>
          ) : null}
        </View>
        <TourTarget id={ACTIVE_WORKOUT_TOUR_TARGETS.currentSets} style={styles.listContent}>
          {!isCompletionOnly && metricType !== "distance" && <SetTableHeader exercise={exercise} hasTimerButton />}
          {sets.map((item, index) => (
            <ExerciseSetItem
              key={item.id}
              set={item}
              index={index + 1}
              isActive={index === activeSetIndex}
              type={exercise.metricType}
              completedSets={completedSets}
              exerciseId={exercise.id}
              onEditSet={handleOnEdit}
              onDeleteSet={!exercise.supersetId && index > 0 ? handleDeleteSet : undefined}
              exercise={exercise}
              lastSet={lastSets[index]}
              onUseLastSet={getUseLastSetHandler(item, lastSets[index])}
              showsRunTracker={showsRunTracker && index === activeSetIndex}
              run={index === activeSetIndex ? currentRun : null}
              onEnterManually={canTrackRun && index === activeSetIndex ? () => setManualRunSetId(item.id) : undefined}
            />
          ))}
        </TourTarget>
      </View>

      <View style={styles.footerContainer}>
        {!isCompletionOnly && !showsRunTracker && (
          <TouchableOpacity style={styles.addSetButtonContainer} onPress={() => handleAddSet(exercise.id)}>
            <Entypo name="plus" size={14} color={Colors.icon} />
            <ThemedText style={styles.addSetButtonText}>
              {exercise.supersetId ? "ADD ROUND" : getSetCallToActionText()}
            </ThemedText>
          </TouchableOpacity>
        )}
        {currentSet && !showsRunTracker && (
          <TourTarget id={ACTIVE_WORKOUT_TOUR_TARGETS.completeSet} style={styles.tourTarget}>
            <ThemedButton
              title={
                isCompletionOnly
                  ? "FINISH ACTIVITY"
                  : activeSetIndex >= sets.length - 1
                    ? "FINISH EXERCISE"
                    : `COMPLETE ${setLabel.toLocaleUpperCase()}`
              }
              onPress={handleCompleteSet}
            />
          </TourTarget>
        )}
        {canTrackRun && !showsRunTracker && (
          <TouchableOpacity style={styles.runButton} onPress={handleReturnToRun} accessibilityRole="button">
            <ThemedText style={styles.runButtonText}>
              {currentSet?.durationSec ? "Continue run" : "Use the timer"}
            </ThemedText>
          </TouchableOpacity>
        )}
      </View>

      {isMetricSheetVisible && (
        <ChangeMetricTypeSheet
          exerciseName={name}
          currentMetricType={metricType}
          allowedMetricTypes={allowedMetricTypes}
          onClose={() => setIsMetricSheetVisible(false)}
          onSelectMetricType={(metricType) => handleChangeMetricType(exercise.id, metricType)}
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
          onSave={handleChangeRepRange}
        />
      )}
    </View>
  );
};

export default CurrentWorkoutCard;

const styles = StyleSheet.create({
  container: {
    backgroundColor: Colors.background.secondary,
    borderWidth: 2,
    borderColor: Colors.accent.primary,
    borderRadius: 16,
    overflow: "hidden",
  },
  topSection: {
    paddingHorizontal: 12,
    paddingVertical: 16,
    backgroundColor: "#c6a34a0c",
    borderBottomColor: "#c6a34a38",
    borderBottomWidth: 1,
    gap: 5,
  },
  supersetHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingBottom: 10,
  },
  supersetHeaderText: {
    color: Colors.accent.primary,
    fontFamily: Typography.family.primary.semibold,
    fontSize: 12,
    flexShrink: 1,
  },
  headerContainer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 7,
  },
  listNumContainer: {
    backgroundColor: Colors.accent.primary,
    justifyContent: "center",
    alignItems: "center",
    height: 24,
    width: 24,
    borderRadius: 6,
  },
  listNumText: {
    color: Colors.background.primary,
    fontFamily: Typography.family.secondary.regular,
    fontSize: 12,
  },
  currentText: {
    color: Colors.accent.primary,
    fontFamily: Typography.family.primary.semibold,
    fontSize: 12,
    letterSpacing: 1.8,
    flex: 1,
  },
  setTrackerText: {
    fontFamily: Typography.family.secondary.regular,
    fontSize: 12,
    color: Colors.icon,
  },
  nameButton: {
    alignSelf: "flex-start",
  },
  exerciseName: {
    fontFamily: Typography.family.primary.bold,
    fontSize: 20,
    letterSpacing: -0.5,
  },
  repRange: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  repRangeText: {
    color: Colors.icon,
    fontSize: 12,
    flexShrink: 1,
  },
  repRangeValue: {
    color: Colors.accent.primary,
    fontSize: 12,
  },
  exercisesContainer: {
    paddingHorizontal: 12,
  },
  list: {
    maxHeight: 250,
  },
  listContent: {
    paddingTop: 20,
    gap: 12,
    paddingBottom: 8,
  },
  exerciseSetContainer: {
    backgroundColor: "#c6a34a0c",
    borderRadius: Border.radius.md,
    // Always there, but only visible on the current set, so every row's columns line up.
    borderWidth: 2,
    borderColor: "transparent",
    padding: 10,
  },
  // Border radius here shapes the tour spotlight to match the button.
  tourTarget: {
    borderRadius: Border.radius.md,
  },

  footerContainer: {
    paddingHorizontal: 12,
    paddingBottom: 20,
    gap: 10,
  },
  notePreviewCard: {
    flexDirection: "row",
    gap: 10,
    padding: 12,
    borderRadius: Border.radius.md,
    backgroundColor: "rgba(198, 163, 74, 0.08)",
    borderWidth: 1,
    borderColor: "rgba(198, 163, 74, 0.18)",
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

  addSetButtonContainer: {
    flexDirection: "row",
    gap: 5,
    borderWidth: 1,
    borderColor: Colors.inputBorder,
    borderStyle: "dashed",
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
  runButton: {
    alignItems: "center",
    paddingTop: 8,
  },
  runButtonText: {
    color: Colors.accent.primary,
    fontSize: 14,
  },
  iconContainer: {
    width: 32,
    height: 32,
    backgroundColor: Colors.background.secondary,
    borderColor: Colors.cardBorder,
    borderWidth: 1,
    borderRadius: Border.radius.md,
    justifyContent: "center",
    alignItems: "center",
  },
});
