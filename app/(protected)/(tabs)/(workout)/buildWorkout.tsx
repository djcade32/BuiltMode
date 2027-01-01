import RestTimerSheet from "@/components/workout/RestTimerSheet";
import { configureRestTimer } from "@/lib/utils/restTimer";
import { ThemedText } from "@/components/themed-text";
import DropdownMenu, { DropdownMenuOption } from "@/components/ui/DropdownMenu";
import ThemedButton from "@/components/ui/ThemedButton";
import AddExerciseSheet from "@/components/workout/AddExerciseSheet";
import BuildExerciseItem from "@/components/workout/BuildExerciseItem";
import BuildSupersetItem from "@/components/workout/BuildSupersetItem";
import ReorderExercisesSheet from "@/components/workout/ReorderExercisesSheet";
import CreateSupersetSheet from "@/components/workout/CreateSupersetSheet";
import WorkoutKeyboardToolbar, {
  WORKOUT_KEYBOARD_TOOLBAR_SPACE,
} from "@/components/workout/WorkoutKeyboardToolbar";
import WorkoutNameSheet from "@/components/workout/WorkoutNameSheet";
import WorkoutNoteSheet from "@/components/workout/WorkoutNoteSheet";
import WorkoutTypeSheet from "@/components/workout/WorkoutTypeSheet";
import { Border, Colors, Typography } from "@/constants/theme";
import { useFirstVisitTour } from "@/hooks/tours/useFirstVisitTour";
import { useTourScrollOffset } from "@/hooks/tours/useTourScrollOffset";
import { useLastWorkouts } from "@/hooks/workouts/useExerciseStats";
import { useSaveWorkoutTemplate } from "@/hooks/workouts/useSaveWorkoutTemplate";
import {
  BUILD_TOUR_TARGETS,
  buildWorkoutEmptySteps,
  buildWorkoutExerciseSteps,
} from "@/lib/tours/buildWorkoutTours";
import { TOUR_IDS } from "@/lib/tours/tourConfig";
import { withRepRange } from "@/lib/utils/repRange";
import { getStartingSetCount } from "@/lib/utils/startingSets";
import { firstLetterToUpperCase } from "@/lib/utils/string";
import { flattenWorkoutGroups, getWorkoutGroups, type WorkoutGroup } from "@/lib/utils/workoutGroups";
import { getTemplateSaveErrorMessage } from "@/lib/utils/workoutSaveError";
import {
  addExercisesToSuperset,
  addSupersetRound,
  createSuperset,
  removeExerciseWithSuperset,
  removeLastSupersetRound,
  separateSuperset,
} from "@/packages/shared/src/utils/supersets";
import { useUserStore } from "@/stores/user-store";
import { useWorkoutStore } from "@/stores/workout-store";
import {
  Exercise,
  ExerciseMetricType,
  ExerciseSet,
  ExerciseUnit,
  getExerciseId,
  RepRange,
  withExerciseUnit,
  withMetricType,
  WorkoutType,
} from "@builtmode/shared";
import { Entypo, FontAwesome5, FontAwesome6, MaterialIcons } from "@expo/vector-icons";
import { useQueryClient } from "@tanstack/react-query";
import { TourTarget } from "@wrack/react-native-tour-guide";
import { useRouter } from "expo-router";
import { useBottomTabBarHeight } from "expo-router/js-tabs";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert, FlatList, Keyboard, KeyboardAvoidingView, ListRenderItemInfo, Platform, StyleSheet, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Toast from "react-native-toast-message";
import { v4 as uuidv4 } from "uuid";

type PendingScrollAction =
  | {
      type: "exercise_added";
    }
  | {
      type: "set_added";
      exerciseId: string;
    };

const BuildWorkout = () => {
  const tabBarHeight = useBottomTabBarHeight();
  const router = useRouter();
  const listRef = useRef<FlatList<WorkoutGroup>>(null);
  const queryClient = useQueryClient();
  const exerciseInputBlurTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingScrollActionRef = useRef<PendingScrollAction | null>(null);

  const { setInitialWorkout, initialWorkout, saveWorkoutAsTemplate, startWorkout } = useWorkoutStore();
  const { user } = useUserStore();
  const saveTemplateWithConfirmation = useSaveWorkoutTemplate(saveWorkoutAsTemplate, user?.uid);

  const [exercises, setExercises] = useState<Exercise[]>(initialWorkout?.exercises ?? []);
  const [workoutType, setWorkoutType] = useState<WorkoutType>(initialWorkout?.workoutType ?? "strength");
  const [workoutName, setWorkoutName] = useState<string | undefined>(initialWorkout?.name ?? undefined);
  const [workoutNotes, setWorkoutNotes] = useState<string>(initialWorkout?.notes ?? "");

  const [restExerciseId, setRestExerciseId] = useState<string | null>(null);
  const [supersetSourceId, setSupersetSourceId] = useState<string | null>(null);
  const restExercise = exercises.find((exercise) => exercise.id === restExerciseId);
  const workoutGroups = useMemo(() => getWorkoutGroups(exercises), [exercises]);
  const restGroup = workoutGroups.find((group) => group.kind === "superset" && group.supersetId === restExercise?.supersetId);
  const supersetSource = exercises.find((exercise) => exercise.id === supersetSourceId);
  // One exercise when creating a superset, or all of its members when adding to one.
  const supersetMembers = workoutGroups.find((group) => group.exercises.some((exercise) => exercise.id === supersetSourceId))
    ?.exercises ?? [];
  const [isAddExerciseSheetOpen, setIsAddExerciseSheetOpen] = useState(false);
  const [isWorkoutTypeSheetVisible, setIsWorkoutTypeSheetVisible] = useState(false);
  const [isWorkoutNameSheetVisible, setIsWorkoutNameSheetVisible] = useState(false);
  const [isWorkoutNoteSheetVisible, setIsWorkoutNoteSheetVisible] = useState(false);
  const [isReorderSheetVisible, setIsReorderSheetVisible] = useState(false);
  const [isDropdownOpened, setIsDropdownOpened] = useState<boolean>(false);
  const [isEditingExerciseInput, setIsEditingExerciseInput] = useState(false);

  const displayWorkoutName = workoutName ?? `${firstLetterToUpperCase(workoutType)} Workout`;
  const hasWorkoutNotes = Boolean(workoutNotes.trim());

  const isExerciseEditingMode =
    isEditingExerciseInput &&
    !restExerciseId &&
    !supersetSource &&
    !isAddExerciseSheetOpen &&
    !isWorkoutNameSheetVisible &&
    !isReorderSheetVisible &&
    !isWorkoutNoteSheetVisible;

  const hasAtLeastOneSet = exercises.some((exercise) => exercise.sets.length > 0);
  const firstExerciseId = exercises[0]?.id;
  const lastWorkouts = useLastWorkouts(
    user?.uid ?? "",
    exercises.map(getExerciseId).filter((id): id is string => id !== null),
  );

  const { trackScrollOffset, getCurrentScrollOffset } = useTourScrollOffset();

  // Only run tours when no sheet or keyboard is covering the screen.
  const isScreenUnobstructed =
    !restExerciseId &&
    !supersetSource &&
    !isAddExerciseSheetOpen &&
    !isWorkoutTypeSheetVisible &&
    !isWorkoutNameSheetVisible &&
    !isReorderSheetVisible &&
    !isWorkoutNoteSheetVisible &&
    !isEditingExerciseInput;

  useFirstVisitTour(TOUR_IDS.buildWorkoutEmpty, buildWorkoutEmptySteps, {
    enabled: isScreenUnobstructed && exercises.length === 0,
  });

  useFirstVisitTour(TOUR_IDS.buildWorkoutExercise, buildWorkoutExerciseSteps, {
    enabled: isScreenUnobstructed && exercises.length > 0,
    scrollRef: listRef,
    getCurrentScrollOffset,
  });

  useEffect(() => {
    return () => {
      if (exerciseInputBlurTimeoutRef.current) {
        clearTimeout(exerciseInputBlurTimeoutRef.current);
      }
    };
  }, []);

  const handleExerciseInputFocus = useCallback(() => {
    if (exerciseInputBlurTimeoutRef.current) {
      clearTimeout(exerciseInputBlurTimeoutRef.current);
    }

    setIsEditingExerciseInput(true);
  }, []);

  const handleExerciseInputBlur = useCallback(() => {
    exerciseInputBlurTimeoutRef.current = setTimeout(() => {
      setIsEditingExerciseInput(false);
    }, 80);
  }, []);

  const showToast = (message: string, actionText?: string, action?: () => void) => {
    Toast.show({
      type: "success",
      text1: message,
      props: { action, actionText },
    });
  };

  const handleOpenWorkoutNoteSheet = useCallback(() => {
    setIsEditingExerciseInput(false);
    setIsWorkoutNoteSheetVisible(true);
  }, []);

  const handleSaveAsTemplate = useCallback(
    async function saveBuiltWorkout() {
      function ErrorAlert(error?: unknown) {
        return Alert.alert("Unable to save template", getTemplateSaveErrorMessage(error), [
          { text: "Try again", onPress: saveBuiltWorkout },
          {
            text: "Close",
            style: "destructive",
          },
        ]);
      }

      try {
        const template = await saveTemplateWithConfirmation({
          name: displayWorkoutName,
          workoutType,
          exercises,
          notes: workoutNotes.trim(),
        });

        if (template === null) return;
        if (!template) {
          ErrorAlert();
          return;
        }

        queryClient.invalidateQueries({ queryKey: ["templates", user?.uid ?? ""] });

        showToast("Workout saved as template", "View", () =>
          router.push("/(protected)/(tabs)/(workout)/viewTemplates"),
        );
      } catch (error) {
        console.error("Error saving workout as template: ", error);
        ErrorAlert(error);
      }
    },
    [
      displayWorkoutName,
      workoutType,
      exercises,
      workoutNotes,
      saveTemplateWithConfirmation,
      queryClient,
      user?.uid,
      router,
    ],
  );

  const dropDownOptions: DropdownMenuOption[] = useMemo(
    () => [
      {
        onSelect: () => {
          setIsEditingExerciseInput(false);
          setIsWorkoutNameSheetVisible(true);
        },
        text: "Edit Name",
        icon: <MaterialIcons name="edit" size={14} color={Colors.icon} />,
      },
      {
        onSelect: handleOpenWorkoutNoteSheet,
        text: hasWorkoutNotes ? "Edit Note" : "Add Note",
        icon: <FontAwesome5 name="sticky-note" size={14} color={Colors.icon} />,
      },
      {
        onSelect: () => {
          Keyboard.dismiss();
          setIsEditingExerciseInput(false);
          setIsReorderSheetVisible(true);
        },
        text: "Reorder Exercises",
        icon: <MaterialIcons name="reorder" size={14} color={Colors.icon} />,
        disabled: workoutGroups.length < 2,
      },
      {
        onSelect: handleSaveAsTemplate,
        text: "Save As Template",
        icon: <MaterialIcons name="save" size={14} color={Colors.gray} />,
        disabled: !exercises.length,
      },
    ],
    [exercises.length, workoutGroups.length, handleSaveAsTemplate, handleOpenWorkoutNoteSheet, hasWorkoutNotes],
  );

  const scrollToPendingTarget = useCallback(() => {
    const pendingAction = pendingScrollActionRef.current;

    if (!pendingAction) return;

    pendingScrollActionRef.current = null;

    requestAnimationFrame(() => {
      if (pendingAction.type === "exercise_added") {
        listRef.current?.scrollToEnd({ animated: true });
        return;
      }

      const exerciseIndex = workoutGroups.findIndex((group) =>
        group.exercises.some((exercise) => exercise.id === pendingAction.exerciseId),
      );

      if (exerciseIndex === -1) return;

      listRef.current?.scrollToIndex({
        index: exerciseIndex,
        animated: true,
        viewPosition: 1,
      });
    });
  }, [workoutGroups]);

  const handleScrollToIndexFailed = useCallback((info: any) => {
    const offset = Math.max(0, info.averageItemLength * info.index);

    listRef.current?.scrollToOffset({
      offset,
      animated: true,
    });

    setTimeout(() => {
      listRef.current?.scrollToIndex({
        index: info.index,
        animated: true,
        viewPosition: 1,
      });
    }, 120);
  }, []);

  const handleReorderExercises = (groups: WorkoutGroup[]) => {
    pendingScrollActionRef.current = null;
    setExercises(flattenWorkoutGroups(groups));
    setIsReorderSheetVisible(false);
  };

  const handleDelete = (exercise: Exercise) => {
    const { id } = exercise;

    pendingScrollActionRef.current = null;

    return setExercises((prev) => removeExerciseWithSuperset(prev, id));
  };

  const handleAddExercises = (addedExercises: Exercise[]) => {
    pendingScrollActionRef.current = {
      type: "exercise_added",
    };

    setExercises((prev) => [...prev, ...addedExercises]);
  };

  const handleAddSet = (id: string, addedSet: ExerciseSet) => {
    pendingScrollActionRef.current = {
      type: "set_added",
      exerciseId: id,
    };

    setExercises((prevExercises) =>
      prevExercises.map((exercise) => {
        if (exercise.id === id && !exercise.supersetId) {
          return {
            ...exercise,
            sets: [...exercise.sets, addedSet],
          };
        }

        return exercise;
      }),
    );
  };

  const handleDeleteSet = (exerciseId: string, setId: string) => {
    pendingScrollActionRef.current = null;

    setExercises((prevExercises) =>
      prevExercises.map((exercise) => {
        if (exercise.id === exerciseId && !exercise.supersetId) {
          return {
            ...exercise,
            sets: exercise.sets.filter((set) => setId !== set.id),
          };
        }

        return exercise;
      }),
    );
  };

  const handleEditSet = (exerciseId: string, setId: string, updatedSet: ExerciseSet) => {
    setExercises((prevExercises) =>
      prevExercises.map((exercise) => {
        if (exercise.id === exerciseId) {
          return {
            ...exercise,
            sets: exercise.sets.map((set) => (set.id === setId ? updatedSet : set)),
          };
        }

        return exercise;
      }),
    );
  };

  const applyMetricTypeChange = (exerciseId: string, metricType: ExerciseMetricType) => {
    pendingScrollActionRef.current = null;

    setExercises((prevExercises) =>
      prevExercises.map((exercise) => {
        if (exercise.id === exerciseId) {
          return {
            ...withMetricType(exercise, metricType),
            sets: Array.from(
              {
                length: exercise.supersetId
                  ? exercise.sets.length
                  : getStartingSetCount({ exerciseId: exercise.exerciseId, metricType }),
              },
              () => ({ id: `${uuidv4()}-set` }),
            ),
          };
        }

        return exercise;
      }),
    );
  };

  const handleChangeMetricType = (exerciseId: string, metricType: ExerciseMetricType) => {
    const exercise = exercises.find((item) => item.id === exerciseId);
    if (exercise?.supersetId) {
      Alert.alert(
        "Change Metric?",
        "This clears this exercise’s set values while keeping the superset’s round count. The other exercises stay unchanged.",
        [
          { text: "Cancel", style: "cancel" },
          {
            text: "Change Metric",
            style: "destructive",
            onPress: () => applyMetricTypeChange(exerciseId, metricType),
          },
        ],
      );
      return;
    }
    applyMetricTypeChange(exerciseId, metricType);
  };

  const handleChangeExerciseUnit = (exerciseId: string, exerciseUnit: ExerciseUnit) => {
    pendingScrollActionRef.current = null;
    setExercises((prevExercises) =>
      prevExercises.map((exercise) => {
        if (exercise.id === exerciseId) {
          return withExerciseUnit(exercise, exerciseUnit);
        }

        return exercise;
      }),
    );
  };

  const handleChangeExerciseNotes = (exerciseId: string, notes: string) => {
    setExercises((prevExercises) =>
      prevExercises.map((exercise) => {
        if (exercise.id === exerciseId) {
          return {
            ...exercise,
            notes,
          };
        }

        return exercise;
      }),
    );
  };

  const handleChangeRepRange = (exerciseId: string, repRange: RepRange | undefined) => {
    setExercises((prevExercises) =>
      prevExercises.map((exercise) => (exercise.id === exerciseId ? withRepRange(exercise, repRange) : exercise)),
    );
  };

  const handleCompleteBuild = () => {
    console.log("Build Workout: ", exercises);

    setInitialWorkout({
      name: displayWorkoutName,
      workoutType,
      exercises,
      notes: workoutNotes.trim(),
      crewWorkout: initialWorkout?.crewWorkout,
    });

    router.push("/(protected)/(tabs)/(workout)/confirmWorkout");
  };

  const handleStartWorkout = () => {
    if (!user) return;
    const id = `${uuidv4()}-workout`;
    startWorkout({
      name: displayWorkoutName,
      sessionId: id,
      uid: user?.uid,
      exercises,
      workoutType,
      notes: workoutNotes,
      crewWorkout: initialWorkout?.crewWorkout,
    });
  };

  const handleBackPress = () => {
    router.dismiss();
    setInitialWorkout(null);
  };

  const handleOpenAddExerciseSheet = () => {
    setIsEditingExerciseInput(false);
    setIsAddExerciseSheetOpen(true);
  };

  const handleOpenSuperset = (exercise: Exercise) => {
    setIsEditingExerciseInput(false);
    setSupersetSourceId(exercise.id);
  };

  const handleConfirmSuperset = (exerciseIds: string[], fillMissingSets: boolean) => {
    if (!supersetSource) return;
    const fillOptions = fillMissingSets ? { fillMissingSets: { createSetId: () => `${uuidv4()}-set` } } : {};
    const grouped = supersetSource.supersetId
      ? addExercisesToSuperset(exercises, { supersetId: supersetSource.supersetId, exerciseIds, ...fillOptions })
      : createSuperset(exercises, {
          supersetId: uuidv4(),
          exerciseIds: [supersetSource.id, ...exerciseIds],
          ...fillOptions,
        });
    pendingScrollActionRef.current = { type: "set_added", exerciseId: supersetSource.id };
    setExercises(grouped);
    setSupersetSourceId(null);
  };

  const handleAddRound = (group: Extract<WorkoutGroup, { kind: "superset" }>) => {
    pendingScrollActionRef.current = { type: "set_added", exerciseId: group.exercises[group.exercises.length - 1].id };
    setExercises((prev) => addSupersetRound(prev, group.supersetId, () => `${uuidv4()}-set`));
  };

  const handleRemoveRound = (group: Extract<WorkoutGroup, { kind: "superset" }>) => {
    if (group.exercises[0].sets.length <= 1) return;
    const remove = () => {
      pendingScrollActionRef.current = null;
      setExercises((prev) => removeLastSupersetRound(prev, group.supersetId));
    };
    const hasValues = group.exercises.some((exercise) =>
      Object.entries(exercise.sets[exercise.sets.length - 1]).some(
        ([key, value]) => key !== "id" && value !== undefined,
      ),
    );
    if (hasValues) {
      Alert.alert("Remove Last Round?", "The last set and its values will be removed from every exercise in the superset.", [
        { text: "Cancel", style: "cancel" },
        { text: "Remove Round", style: "destructive", onPress: remove },
      ]);
    } else remove();
  };

  const handleSeparate = (supersetId: string) => {
    pendingScrollActionRef.current = null;
    setExercises((prev) => separateSuperset(prev, supersetId));
  };

  const handleDeleteSuperset = (supersetId: string) => {
    Alert.alert("Delete All Exercises?", "Every exercise in this superset, with its sets and notes, will be deleted.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete All",
        style: "destructive",
        onPress: () => {
          pendingScrollActionRef.current = null;
          setExercises((prev) => prev.filter((exercise) => exercise.supersetId !== supersetId));
        },
      },
    ]);
  };

  const renderItem = ({ item }: ListRenderItemInfo<WorkoutGroup>) => {
    const cards = item.exercises.map((exercise, index) => (
      <BuildExerciseItem
        key={exercise.id}
        exercise={exercise}
        lastWorkouts={lastWorkouts[getExerciseId(exercise) ?? ""]}
        onConfigureRest={!exercise.supersetId && exercise.metricType !== "completion" ? () => setRestExerciseId(exercise.id) : undefined}
        supersetLabel={item.kind === "superset" ? `${item.label}${index + 1}` : undefined}
        isTourTarget={exercise.id === firstExerciseId}
        onCreateSuperset={exercise.metricType !== "completion" ? handleOpenSuperset : undefined}
        onDeleteExercise={handleDelete}
        onAddSet={handleAddSet}
        onDeleteSet={handleDeleteSet}
        onEditSet={handleEditSet}
        onChangeExerciseNotes={handleChangeExerciseNotes}
        onChangeMetricType={handleChangeMetricType}
        onChangeExerciseUnit={handleChangeExerciseUnit}
        onChangeRepRange={handleChangeRepRange}
        onExerciseInputFocus={handleExerciseInputFocus}
        onExerciseInputBlur={handleExerciseInputBlur}
      />
    ));
    return (
      <>
        {item.kind === "superset" ? (
          <BuildSupersetItem
            label={item.label}
            restSeconds={item.exercises[0].supersetRestSeconds}
            onConfigureRest={() => setRestExerciseId(item.exercises[0].id)}
            exerciseCount={item.exercises.length}
            rounds={item.exercises[0].sets.length}
            onAddExercises={() => handleOpenSuperset(item.exercises[0])}
            isTourTarget={item.exercises[0].id === firstExerciseId}
            onAddRound={() => handleAddRound(item)}
            onRemoveRound={() => handleRemoveRound(item)}
            onSeparate={() => handleSeparate(item.supersetId)}
            onDelete={() => handleDeleteSuperset(item.supersetId)}
          >
            {cards}
          </BuildSupersetItem>
        ) : (
          cards
        )}
      </>
    );
  };

  const workoutNoteCard = hasWorkoutNotes ? (
    <TouchableOpacity activeOpacity={0.85} style={styles.workoutNotePreviewCard} onPress={handleOpenWorkoutNoteSheet}>
      <View style={styles.workoutNotePreviewIcon}>
        <FontAwesome5 name="sticky-note" size={11} color={Colors.accent.primary} />
      </View>

      <View style={styles.workoutNotePreviewCopy}>
        <ThemedText style={styles.workoutNotePreviewLabel}>WORKOUT NOTE</ThemedText>
        <ThemedText style={styles.workoutNotePreviewText}>{workoutNotes}</ThemedText>
      </View>
    </TouchableOpacity>
  ) : null;

  const noExercisesView = (
    <View style={styles.noExercisesContainer}>
      <View style={styles.noExercisesIconContainer}>
        <FontAwesome6 name="dumbbell" size={24} color={Colors.accent.primary} />
      </View>

      <ThemedText style={styles.noExercisesTitle}>Start empty or build first</ThemedText>

      <ThemedText style={styles.noExercisesSubtext}>
        Begin your workout now and add exercises as you go, or build your workout first.
      </ThemedText>

      <View style={styles.noExercisesActions}>
        {/* <TouchableOpacity activeOpacity={0.9} style={styles.startWorkoutEmptyButton} onPress={handleCompleteBuild}>
          <FontAwesome6 name="play" size={13} color={Colors.background.primary} />
          <ThemedText style={styles.startWorkoutEmptyButtonText}>START WORKOUT EMPTY</ThemedText>
        </TouchableOpacity> */}
        <TourTarget id={BUILD_TOUR_TARGETS.startEmpty} style={styles.tourTarget}>
          <ThemedButton
            title="START WORKOUT EMPTY"
            fontSize={Typography.size.sm}
            preIcon={{
              familyIcon: FontAwesome6,
              name: "play",
            }}
            onPress={handleStartWorkout}
          />
        </TourTarget>

        <TourTarget id={BUILD_TOUR_TARGETS.addExercise} style={styles.tourTarget}>
          <TouchableOpacity
            activeOpacity={0.85}
            style={[styles.addExerciseButton, styles.emptyAddExerciseButton]}
            onPress={handleOpenAddExerciseSheet}
          >
            <Entypo name="plus" size={18} color={Colors.icon} />
            <ThemedText style={styles.addExerciseButtonText}>ADD EXERCISE</ThemedText>
          </TouchableOpacity>
        </TourTarget>
      </View>

      <View style={styles.emptyStateHelper}>
        <FontAwesome6 name="circle-info" size={13} color={Colors.accent.secondary} />
        <ThemedText style={styles.emptyStateHelperText}>
          You can add exercises anytime during the workout.
        </ThemedText>
      </View>
    </View>
  );

  return (
    <View style={{ flex: 1 }}>
      <KeyboardAvoidingView
        style={styles.keyboardAvoidingContainer}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        {isDropdownOpened && <View style={styles.dropdownOverlay} />}

        <SafeAreaView style={styles.container} edges={["top"]}>
          {/* HEADER */}
          <View style={styles.header}>
            <TouchableOpacity activeOpacity={0.8} style={styles.iconContainer} onPress={handleBackPress}>
              <FontAwesome6 name="arrow-left" size={14} color={Colors.gray} />
            </TouchableOpacity>

            <ThemedText style={styles.headerText} numberOfLines={1}>
              {displayWorkoutName}
            </ThemedText>

            <TourTarget id={BUILD_TOUR_TARGETS.headerMenu} style={styles.tourTarget}>
              <TouchableOpacity activeOpacity={0.8} style={styles.iconContainer}>
                <DropdownMenu
                  onClose={() => setIsDropdownOpened((prev) => !prev)}
                  renderTriggerItem={<MaterialIcons name="more-horiz" size={22} color={Colors.icon} />}
                  options={dropDownOptions}
                />
              </TouchableOpacity>
            </TourTarget>
          </View>

          <View style={styles.content}>
            {!isExerciseEditingMode && (
              <TourTarget
                id={BUILD_TOUR_TARGETS.workoutType}
                style={[styles.tourTarget, styles.workoutTypeTourTarget]}
              >
                <TouchableOpacity
                  activeOpacity={0.85}
                  style={styles.workoutTypeRow}
                  onPress={() => setIsWorkoutTypeSheetVisible(true)}
                  accessibilityRole="button"
                  accessibilityLabel={`Workout type, ${firstLetterToUpperCase(workoutType)}`}
                >
                  <ThemedText style={styles.workoutTypeLabel}>WORKOUT TYPE</ThemedText>
                  <ThemedText style={styles.workoutTypeValue}>{firstLetterToUpperCase(workoutType)}</ThemedText>
                  <FontAwesome6 name="chevron-down" size={12} color={Colors.accent.primary} />
                </TouchableOpacity>
              </TourTarget>
            )}

            <View style={styles.exerciseListContainer}>
              {exercises.length ? (
                <FlatList
                  ref={listRef}
                  data={workoutGroups}
                  keyExtractor={(item) => item.id}
                  renderItem={renderItem}
                  contentContainerStyle={[
                    styles.exerciseListContent,
                    isExerciseEditingMode && styles.exerciseListContentEditing,
                  ]}
                  showsVerticalScrollIndicator={false}
                  style={styles.exerciseList}
                  onContentSizeChange={scrollToPendingTarget}
                  onScroll={(event) => trackScrollOffset(event.nativeEvent.contentOffset.y)}
                  scrollEventThrottle={16}
                  onScrollToIndexFailed={handleScrollToIndexFailed}
                  // Stays in place while typing, because removing it would make the focused input jump.
                  ListHeaderComponent={workoutNoteCard}
                  keyboardShouldPersistTaps="handled"
                  keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}
                  ListFooterComponentStyle={styles.listFooterComponent}
                  ListFooterComponent={() => {
                    if (isExerciseEditingMode) return null;

                    return (
                      <View style={styles.footerActions}>
                        <TouchableOpacity
                          activeOpacity={0.85}
                          style={styles.addExerciseButton}
                          onPress={handleOpenAddExerciseSheet}
                        >
                          <Entypo name="plus" size={18} color={Colors.icon} />
                          <ThemedText style={styles.addExerciseButtonText}>ADD EXERCISE</ThemedText>
                        </TouchableOpacity>

                        <TourTarget id={BUILD_TOUR_TARGETS.completeBuild} style={styles.tourTarget}>
                          <ThemedButton
                            title="COMPLETE BUILD"
                            fontSize={Typography.size.sm}
                            onPress={handleCompleteBuild}
                            disabled={!hasAtLeastOneSet}
                          />
                        </TourTarget>
                      </View>
                    );
                  }}
                />
              ) : (
                <>
                  <View style={styles.emptyStateNote}>{workoutNoteCard}</View>
                  {noExercisesView}
                </>
              )}
            </View>

            {supersetSource && (
              <CreateSupersetSheet
                key={supersetSource.id}
                members={supersetMembers}
                exercises={exercises.filter((exercise) => exercise.metricType !== "completion")}
                onClose={() => setSupersetSourceId(null)}
                onConfirm={handleConfirmSuperset}
              />
            )}

            {isReorderSheetVisible && (
              <ReorderExercisesSheet
                groups={workoutGroups}
                onClose={() => setIsReorderSheetVisible(false)}
                onSave={handleReorderExercises}
              />
            )}

            {restExercise && (
              <RestTimerSheet
                name={restGroup?.kind === "superset" ? `Superset ${restGroup.label}` : restExercise.name}
                seconds={restExercise.supersetId ? restExercise.supersetRestSeconds : restExercise.restSeconds}
                isSuperset={!!restExercise.supersetId}
                onSave={(seconds) => setExercises((current) => configureRestTimer(current, restExercise.id, seconds))}
                onClose={() => setRestExerciseId(null)}
              />
            )}
            {isAddExerciseSheetOpen && (
              <AddExerciseSheet
                onClose={() => {
                  setIsAddExerciseSheetOpen(false);
                  setIsEditingExerciseInput(false);
                }}
                onAdd={handleAddExercises}
                recoveryFirst={workoutType === "recovery"}
              />
            )}

            {isWorkoutTypeSheetVisible && (
              <WorkoutTypeSheet
                selectedType={workoutType}
                onClose={() => setIsWorkoutTypeSheetVisible(false)}
                onSelect={setWorkoutType}
              />
            )}

            {isWorkoutNameSheetVisible && (
              <WorkoutNameSheet
                initialValue={workoutName}
                onClose={() => {
                  setIsWorkoutNameSheetVisible(false);
                  setIsEditingExerciseInput(false);
                }}
                onSave={(name) => {
                  setWorkoutName(name);
                }}
              />
            )}

            {isWorkoutNoteSheetVisible && (
              <WorkoutNoteSheet
                workoutName={displayWorkoutName}
                initialValue={workoutNotes}
                onClose={() => {
                  setIsWorkoutNoteSheetVisible(false);
                  setIsEditingExerciseInput(false);
                }}
                onSave={(note) => {
                  setWorkoutNotes(note);
                }}
              />
            )}
          </View>
        </SafeAreaView>
      </KeyboardAvoidingView>
      <WorkoutKeyboardToolbar bottomOffset={tabBarHeight} />
    </View>
  );
};

export default BuildWorkout;

const styles = StyleSheet.create({
  keyboardAvoidingContainer: {
    flex: 1,
    backgroundColor: Colors.background.primary,
  },

  dropdownOverlay: {
    backgroundColor: Colors.background.primary,
    opacity: 0.8,
    position: "absolute",
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
    zIndex: 100,
  },

  container: {
    backgroundColor: Colors.background.primary,
    flex: 1,
  },

  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingHorizontal: 24,
    borderBottomWidth: 1,
    borderBottomColor: "#15181c49",
    alignItems: "center",
    height: 65,
  },

  headerText: {
    fontSize: 16,
    lineHeight: 24,
    letterSpacing: 0.4,
    fontFamily: Typography.family.primary.semibold,
    maxWidth: "62%",
    textAlign: "center",
  },

  // Border radius here shapes the tour spotlight to match the wrapped element.
  tourTarget: {
    borderRadius: Border.radius.md,
  },

  iconContainer: {
    width: 40,
    height: 40,
    backgroundColor: Colors.background.secondary,
    borderColor: Colors.cardBorder,
    borderWidth: 1,
    borderRadius: Border.radius.md,
    justifyContent: "center",
    alignItems: "center",
  },

  content: {
    paddingHorizontal: 12,
    flex: 1,
  },

  // The top margin lives on the tour wrapper so the spotlight doesn't include the empty space above.
  workoutTypeTourTarget: {
    marginTop: 24,
  },

  workoutTypeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minHeight: 48,
    paddingHorizontal: 14,
    borderRadius: Border.radius.md,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
    backgroundColor: Colors.background.secondary,
  },

  workoutTypeValue: {
    fontSize: 14,
    fontFamily: Typography.family.primary.semibold,
  },

  workoutTypeLabel: {
    flex: 1,
    fontSize: 12,
    color: Colors.icon,
    fontFamily: Typography.family.primary.semibold,
  },

  workoutNotePreviewCard: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    padding: 12,
    borderRadius: Border.radius.md,
    backgroundColor: "rgba(198, 163, 74, 0.08)",
    borderWidth: 1,
    borderColor: "rgba(198, 163, 74, 0.18)",
  },

  // Matches the space the exercise list leaves above its first item.
  emptyStateNote: {
    paddingTop: 10,
  },

  workoutNotePreviewIcon: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: "rgba(198, 163, 74, 0.12)",
    alignItems: "center",
    justifyContent: "center",
    marginTop: 2,
  },

  workoutNotePreviewCopy: {
    flex: 1,
    gap: 4,
  },

  workoutNotePreviewLabel: {
    color: Colors.accent.primary,
    fontSize: 10,
    fontFamily: Typography.family.primary.semibold,
    letterSpacing: 1.4,
  },

  workoutNotePreviewText: {
    color: Colors.icon,
    fontFamily: Typography.family.primary.medium,
    fontSize: 13,
    lineHeight: 20,
    flexShrink: 1,
  },

  exerciseListContainer: {
    flex: 1,
  },

  exerciseList: {
    flex: 1,
  },

  exerciseListContent: {
    gap: 16,
    paddingTop: 10,
    paddingBottom: 10,
    flexGrow: 1,
  },

  exerciseListContentEditing: {
    paddingTop: 16,
    paddingBottom: WORKOUT_KEYBOARD_TOOLBAR_SPACE,
  },

  listFooterComponent: {
    flex: 1,
    justifyContent: "flex-end",
  },

  noExercisesContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingBottom: 52,
  },

  noExercisesIconContainer: {
    borderColor: "rgba(198, 163, 74, 0.24)",
    borderWidth: 1,
    backgroundColor: "rgba(198, 163, 74, 0.08)",
    width: 72,
    height: 72,
    borderRadius: 72 / 2,
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 30,
  },

  noExercisesTitle: {
    textAlign: "center",
    fontSize: 24,
    lineHeight: 32,
    fontFamily: Typography.family.primary.semibold,
    letterSpacing: 0.2,
  },

  noExercisesSubtext: {
    fontSize: 16,
    lineHeight: 24,
    color: Colors.icon,
    marginTop: 12,
    textAlign: "center",
    maxWidth: 320,
  },

  noExercisesActions: {
    width: "100%",
    gap: 12,
    marginTop: 36,
  },

  startWorkoutEmptyButton: {
    width: "100%",
    backgroundColor: Colors.accent.primary,
    alignItems: "center",
    paddingHorizontal: 24,
    paddingVertical: 17,
    flexDirection: "row",
    justifyContent: "center",
    gap: 10,
    borderRadius: Border.radius.md,
  },

  startWorkoutEmptyButtonText: {
    color: Colors.background.primary,
    textAlign: "center",
    fontSize: 14,
    lineHeight: 18,
    letterSpacing: 0.8,
    fontFamily: Typography.family.primary.semibold,
  },

  emptyAddExerciseButton: {
    width: "100%",
  },

  emptyStateHelper: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    marginTop: 22,
  },

  emptyStateHelperText: {
    color: Colors.icon,
    fontSize: 12,
    lineHeight: 18,
    textAlign: "center",
    flexShrink: 1,
  },

  footerActions: {
    gap: 12,
    paddingBottom: 10,
  },

  addExerciseButton: {
    backgroundColor: Colors.background.secondary,
    alignItems: "center",
    paddingHorizontal: 24,
    paddingVertical: 16,
    flexDirection: "row",
    justifyContent: "center",
    gap: 5,
    borderRadius: Border.radius.md,
    borderWidth: 2,
    borderColor: Colors.cardBorder,
    borderStyle: "dashed",
  },

  addExerciseButtonText: {
    color: Colors.icon,
    textAlign: "center",
    fontSize: 14,
    fontFamily: Typography.family.tertiary.regular,
  },
});
