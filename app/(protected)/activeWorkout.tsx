import FloatingWorkoutTimer from "@/components/workout/FloatingWorkoutTimer";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import { useWorkoutTimer } from "@/hooks/useWorkoutTimer";
import RestTimerSheet from "@/components/workout/RestTimerSheet";
import { reportError, trackEvent } from "@/lib/analytics";
import { configureRestTimer } from "@/lib/utils/restTimer";
import { ThemedText } from "@/components/themed-text";
import { ThemedView } from "@/components/themed-view";
import ModalScreenTourProvider from "@/components/tours/ModalScreenTourProvider";
import DropdownMenu, { DropdownMenuOption } from "@/components/ui/DropdownMenu";
import Progressbar from "@/components/ui/Progressbar";
import ThemedButton from "@/components/ui/ThemedButton";
import ActiveSupersetGroup from "@/components/workout/ActiveSupersetGroup";
import AddExerciseSheet from "@/components/workout/AddExerciseSheet";
import CreateSupersetSheet from "@/components/workout/CreateSupersetSheet";
import CurrentWorkoutCard from "@/components/workout/CurrentWorkoutCard";
import ExerciseNoteSheet from "@/components/workout/ExerciseNoteSheet";
import NextExerciseItem from "@/components/workout/NextExerciseItem";
import { StopwatchDisplay } from "@/components/workout/StopwatchDisplay";
import WorkoutKeyboardToolbar, {
  WORKOUT_KEYBOARD_TOOLBAR_SPACE,
} from "@/components/workout/WorkoutKeyboardToolbar";
import WorkoutNameSheet from "@/components/workout/WorkoutNameSheet";
import WorkoutNoteSheet from "@/components/workout/WorkoutNoteSheet";
import { Border, Colors, Typography } from "@/constants/theme";
import { useFirstVisitTour } from "@/hooks/tours/useFirstVisitTour";
import { useTourScrollOffset } from "@/hooks/tours/useTourScrollOffset";
import { useLastWorkouts } from "@/hooks/workouts/useExerciseStats";
import { useWorkoutLiveActivity } from "@/hooks/useWorkoutLiveActivity";
import { ACTIVE_WORKOUT_TOUR_TARGETS, activeWorkoutSteps } from "@/lib/tours/activeWorkoutTours";
import { TOUR_IDS } from "@/lib/tours/tourConfig";
import { getStartingSetCount } from "@/lib/utils/startingSets";
import { firstLetterToUpperCase } from "@/lib/utils/string";
import { durationTimeString } from "@/lib/utils/time";
import { getSaveErrorMessage, isRetryableSaveError } from "@/lib/utils/workoutSaveError";
import { getWorkoutGroups } from "@/lib/utils/workoutGroups";
import { getSupersetProgress, getUpcomingExerciseIndex } from "@/lib/utils/workoutProgression";
import { Exercise, ExerciseMetricType, ExerciseUnit } from "@/packages/shared/src";
import { getExerciseId, withExerciseUnit, withMetricType } from "@builtmode/shared";
import { useUserStore } from "@/stores/user-store";
import type { ActiveWorkoutEdit } from "@/stores/workout-store";
import { useWorkoutStore } from "@/stores/workout-store";
import { Entypo, FontAwesome5, FontAwesome6, Ionicons, MaterialIcons } from "@expo/vector-icons";
import { TourTarget } from "@wrack/react-native-tour-guide";
import * as Haptics from "expo-haptics";
import { useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  AppState,
  KeyboardAvoidingView as NativeKeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View,
} from "react-native";
import { KeyboardAvoidingView as AndroidKeyboardAvoidingView } from "react-native-keyboard-controller";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { useStopwatch } from "react-timer-hook";
import { v4 as uuidv4 } from "uuid";

// Android uses keyboard animation progress so spacing resets when the keyboard closes.
const KeyboardAvoidingView =
  Platform.OS === "android" ? AndroidKeyboardAvoidingView : NativeKeyboardAvoidingView;

const SAVE_RETRY_INTERVAL_MS = 20_000;

const getStopwatchOffsetFromStartedAtMs = (startedAtMs?: number | null) => {
  const elapsedMs = startedAtMs ? Math.max(0, Date.now() - startedAtMs) : 0;

  /**
   * react-timer-hook's stopwatch offset works by passing a Date
   * that represents the elapsed offset.
   *
   * If the workout started 10 minutes ago, this returns:
   * now + 10 minutes
   *
   * That makes the stopwatch display 00:10:00 instead of 00:00:00.
   */
  return new Date(Date.now() + elapsedMs);
};

const ActiveWorkout = () => {
  const router = useRouter();
  const { timer, remainingSeconds } = useWorkoutTimer();
  const [isManualTimerSheetVisible, setIsManualTimerSheetVisible] = useState(false);

  const { user } = useUserStore();
  const {
    activeWorkoutDraft,
    clearWorkout,
    isWorkoutComplete,
    workoutProgress,
    currentExerciseIndex,
    setCurrentExerciseIndex,
    isLoggingWorkout,
    logWorkout,
    reopenFinishedWorkout,
    updateWorkout,
    editActiveWorkout,
    durationSetTimer,
    setIsWorkoutComplete,
    updateWorkoutProgress,
    activeRun,
    pauseRun,
    resumeRun,
  } = useWorkoutStore();
  const [restExerciseId, setRestExerciseId] = useState<string | null>(null);
  const [supersetSourceId, setSupersetSourceId] = useState<string | null>(null);
  const restExercise = activeWorkoutDraft?.exercises.find((exercise) => exercise.id === restExerciseId);
  const [isWorkoutNameSheetVisible, setIsWorkoutNameSheetVisible] = useState(false);
  const [isWorkoutNoteSheetVisible, setIsWorkoutNoteSheetVisible] = useState(false);
  const [isDropdownOpened, setIsDropdownOpened] = useState<boolean>(false);
  const [workoutNotes, setWorkoutNotes] = useState<string>(activeWorkoutDraft?.notes ?? "");
  const [isAddExerciseSheetOpen, setIsAddExerciseSheetOpen] = useState(false);
  const [isNotesSheetVisible, setIsNotesSheetVisible] = useState(false);

  const lastWorkouts = useLastWorkouts(
    user?.uid ?? "",
    (activeWorkoutDraft?.exercises ?? []).map(getExerciseId).filter((id): id is string => id !== null),
  );

  const finishedDurationSec = activeWorkoutDraft?.finishedDurationSec;
  const isFinishLocked = finishedDurationSec !== undefined && activeWorkoutDraft?.status === "active";
  // Starts true when the app reopens with a finished workout that never saved.
  const [hasSaveFailed, setHasSaveFailed] = useState(isFinishLocked);
  const isWaitingToSave = isFinishLocked && hasSaveFailed;

  const displayWorkoutName =
    activeWorkoutDraft?.name ?? `${firstLetterToUpperCase(activeWorkoutDraft?.workoutType ?? "")} Workout`;

  const hydratedStopwatchStartedAtRef = useRef<number | null>(null);
  const scrollViewRef = useRef<ScrollView | null>(null);
  const { trackScrollOffset, getCurrentScrollOffset } = useTourScrollOffset();

  // Only run the tour once there's an exercise to point at and no sheet is covering the screen.
  useFirstVisitTour(TOUR_IDS.activeWorkout, activeWorkoutSteps, {
    enabled:
      Boolean(activeWorkoutDraft?.exercises.length) &&
      !isManualTimerSheetVisible &&
      !restExerciseId &&
      !supersetSourceId &&
      !isAddExerciseSheetOpen &&
      !isNotesSheetVisible &&
      !isWorkoutNameSheetVisible &&
      !isWorkoutNoteSheetVisible,
    scrollRef: scrollViewRef,
    getCurrentScrollOffset,
  });

  const opacity = useSharedValue(0.4);
  const scale = useSharedValue(1);

  const animatedStyle = useAnimatedStyle(() => {
    return {
      opacity: opacity.value,
      transform: [{ scale: scale.value }],
    };
  });

  useEffect(() => {
    opacity.value = withRepeat(
      withSequence(withTiming(1, { duration: 600 }), withTiming(0.4, { duration: 600 })),
      -1,
      true,
    );

    scale.value = withRepeat(
      withSequence(withTiming(1.4, { duration: 600 }), withTiming(1, { duration: 600 })),
      -1,
      true,
    );
  }, []);

  useEffect(() => {
    if (!activeWorkoutDraft) {
      router.replace("/(protected)/(tabs)/(workout)/log");
    }
  }, [activeWorkoutDraft, router]);

  const initialStopwatchOffset = useMemo(
    () => getStopwatchOffsetFromStartedAtMs(activeWorkoutDraft?.startedAtMs),
    [activeWorkoutDraft?.startedAtMs],
  );

  const stopwatch = useStopwatch({
    autoStart: Boolean(activeWorkoutDraft) && !isFinishLocked,
    interval: 100,
    offsetTimestamp: initialStopwatchOffset,
  });

  const { pause, start, reset, hours, minutes, seconds, isRunning, totalSeconds } = stopwatch;

  const isRunGoing = Boolean(activeRun) && activeRun?.startedAtMs !== null;
  const didWorkoutPauseRunRef = useRef(false);

  const handleTogglePause = useCallback(() => {
    if (isRunning) {
      didWorkoutPauseRunRef.current = isRunGoing;
      // Pause the run first, or the effect below would start the workout again.
      pauseRun();
      pause();
      return;
    }
    start();
    // A run the user had already paused stays paused.
    if (didWorkoutPauseRunRef.current) resumeRun();
  }, [isRunning, isRunGoing, pause, start, pauseRun, resumeRun]);

  // Starting or resuming a run, even from the Lock Screen, also resumes a paused workout.
  useEffect(() => {
    if (isRunGoing && !isRunning) start();
  }, [isRunGoing, isRunning, start]);

  const { endWorkoutLiveActivity } = useWorkoutLiveActivity({
    workout: activeWorkoutDraft,
    workoutProgress,
    currentExerciseIndex,

    elapsedSeconds: totalSeconds,

    isPaused: !isRunning,
    isResting: false,
  });

  useEffect(() => {
    // A finished workout shows its locked duration instead of a running clock.
    if (!activeWorkoutDraft?.startedAtMs || isFinishLocked) return;

    if (hydratedStopwatchStartedAtRef.current === activeWorkoutDraft.startedAtMs) {
      return;
    }

    const offsetTimestamp = getStopwatchOffsetFromStartedAtMs(activeWorkoutDraft.startedAtMs);

    reset(offsetTimestamp, true);
    hydratedStopwatchStartedAtRef.current = activeWorkoutDraft.startedAtMs;
  }, [activeWorkoutDraft?.startedAtMs, isFinishLocked, reset]);

  useEffect(() => {
    if (isWorkoutComplete) scrollViewRef.current?.scrollToEnd({ animated: true });
  }, [isWorkoutComplete]);

  const completedExercises = useMemo(() => {
    let completedExercises = 0;
    if (!workoutProgress) return completedExercises;
    for (const exercise of Object.values(workoutProgress)) {
      completedExercises = exercise.completed ? completedExercises + 1 : completedExercises;
    }
    return completedExercises;
  }, [workoutProgress]);

  const handleExit = useCallback(() => {
    return Alert.alert("Are You Sure?", "All workout progress will be lost.", [
      {
        text: "Continue",
        onPress: async () => {
          await endWorkoutLiveActivity();
          clearWorkout();
        },
        style: "destructive",
      },
      { text: "Cancel" },
    ]);
  }, [clearWorkout, endWorkoutLiveActivity]);

  const handleCompleteWorkout = async () => {
    if (useWorkoutStore.getState().isLoggingWorkout) return;
    try {
      pause();

      const response = await logWorkout(totalSeconds);
      // The user exited while the workout was saving.
      if (!response) return;

      // Lock-screen cleanup is optional and must not delay a saved workout.
      void endWorkoutLiveActivity().catch((error) =>
        console.warn("Unable to end Workout Live Activity:", error),
      );
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);

      router.replace("/(protected)/workoutComplete");
    } catch (error) {
      if (!useWorkoutStore.getState().activeWorkoutDraft) return;
      // Report a lost connection once, not on every retry.
      if (!hasSaveFailed) {
        reportError(error, "completeWorkout");
        trackEvent("workout_save_failed");
      }
      if (isRetryableSaveError(error)) {
        setHasSaveFailed(true);
        return;
      }
      setHasSaveFailed(false);
      resumeStopwatch();
      Alert.alert("Unable to complete workout", getSaveErrorMessage(error));
    }
  };

  /** Runs the clock again from the finished duration, leaving out time spent waiting to save. */
  const resumeStopwatch = () => {
    if (finishedDurationSec === undefined) {
      // A workout the user had paused before finishing stays paused.
      if (isRunning) start();
      return;
    }
    hydratedStopwatchStartedAtRef.current = activeWorkoutDraft?.startedAtMs ?? null;
    reset(new Date(Date.now() + finishedDurationSec * 1000), true);
  };

  const handleKeepTraining = () => {
    setHasSaveFailed(false);
    reopenFinishedWorkout();
    resumeStopwatch();
  };

  // The timers below outlive a render, so they call the newest version of the handler.
  const saveWorkoutRef = useRef(handleCompleteWorkout);
  useEffect(() => {
    saveWorkoutRef.current = handleCompleteWorkout;
  });

  // Reopened with a finished workout that never saved: try again right away.
  useEffect(() => {
    if (isWaitingToSave) void saveWorkoutRef.current();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!isWaitingToSave) return;
    const interval = setInterval(() => void saveWorkoutRef.current(), SAVE_RETRY_INTERVAL_MS);
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") void saveWorkoutRef.current();
    });
    return () => {
      clearInterval(interval);
      subscription.remove();
    };
  }, [isWaitingToSave]);

  const dropDownOptions: DropdownMenuOption[] = useMemo(
    () => [
      {
        onSelect: handleTogglePause,
        text: isRunning ? "Pause" : "Resume",
        icon: <FontAwesome6 name={isRunning ? "pause" : "play"} size={14} color={Colors.icon} />,
      },
      {
        onSelect: () => setIsWorkoutNameSheetVisible(true),
        text: "Edit Name",
        icon: <MaterialIcons name="edit" size={14} color={Colors.icon} />,
      },
      {
        onSelect: () => setIsWorkoutNoteSheetVisible(true),
        text: Boolean(workoutNotes.trim()) ? "Edit Note" : "Add Note",
        icon: <FontAwesome5 name="sticky-note" size={14} color={Colors.icon} />,
      },
      {
        onSelect: () => handleExit(),
        text: "Exit",
        icon: <Ionicons name="exit-outline" size={14} color={Colors.error} />,
        menuOptionCustomStyles: { optionText: { color: Colors.error } },
      },
    ],
    [handleTogglePause, isRunning, handleExit],
  );

  if (!activeWorkoutDraft) return null;

  if (isWaitingToSave) {
    return (
      <ThemedView style={[styles.container, styles.saveWaitingContainer]}>
        <MaterialIcons name="cloud-off" size={40} color={Colors.accent.primary} />
        <View style={styles.saveWaitingCopy} accessibilityLiveRegion="polite">
          <ThemedText style={styles.saveWaitingTitle}>Couldn’t save your workout yet</ThemedText>
          <ThemedText style={styles.saveWaitingText}>
            It’s still on this phone. We’ll keep trying while BuiltMode is open.
          </ThemedText>
          <ThemedText style={styles.saveWaitingText}>
            {displayWorkoutName} • {durationTimeString(finishedDurationSec)}
          </ThemedText>
        </View>
        <View style={styles.saveWaitingActions}>
          <ThemedButton
            title="TRY AGAIN"
            onPress={handleCompleteWorkout}
            disabled={isLoggingWorkout}
            isLoading={isLoggingWorkout}
          />
          <TouchableOpacity
            style={styles.saveWaitingSecondaryButton}
            accessibilityRole="button"
            accessibilityState={{ disabled: isLoggingWorkout }}
            disabled={isLoggingWorkout}
            onPress={handleKeepTraining}
          >
            <ThemedText style={{ color: Colors.accent.primary }}>Keep Training</ThemedText>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.saveWaitingSecondaryButton}
            accessibilityRole="button"
            onPress={handleExit}
          >
            <ThemedText style={{ color: Colors.error }}>Exit Without Saving</ThemedText>
          </TouchableOpacity>
        </View>
      </ThemedView>
    );
  }

  const groups = getWorkoutGroups(activeWorkoutDraft.exercises);
  const restGroup = groups.find((group) => group.kind === "superset" && group.supersetId === restExercise?.supersetId);
  const isUnstarted = (exercise: Exercise) =>
    !workoutProgress?.[exercise.id]?.sets.length &&
    !workoutProgress?.[exercise.id]?.completed &&
    !exercise.sets.some((set) => set.completed) &&
    durationSetTimer?.exerciseId !== exercise.id;
  const eligibleExercises = activeWorkoutDraft.exercises.filter(
    (exercise) => !exercise.supersetId && exercise.metricType !== "completion" && isUnstarted(exercise),
  );
  // One exercise when creating a superset, or all of its members when adding to one.
  const sourceGroup = groups.find(
    (group) =>
      group.exercises.some((exercise) => exercise.id === supersetSourceId) && group.exercises.every(isUnstarted),
  );
  const currentExercise = activeWorkoutDraft.exercises[currentExerciseIndex];
  const currentGroup = groups.find((group) =>
    group.exercises.some((exercise) => exercise.id === currentExercise?.id),
  );
  const currentSupersetLabel =
    currentGroup?.kind === "superset"
      ? `${currentGroup.label}${currentGroup.exercises.findIndex((exercise) => exercise.id === currentExercise?.id) + 1}`
      : undefined;
  const canRemoveRound = (members: Exercise[]) =>
    members[0].sets.length > 1 &&
    members.every((exercise) => {
      const last = exercise.sets[exercise.sets.length - 1];
      return (
        !last.completed &&
        !workoutProgress?.[exercise.id]?.sets.some((set) => set.id === last.id) &&
        !(durationSetTimer?.exerciseId === exercise.id && durationSetTimer.setId === last.id)
      );
    });

  const upcomingExerciseIndex = getUpcomingExerciseIndex(
    activeWorkoutDraft.exercises,
    workoutProgress,
    currentExerciseIndex,
  );

  const handleRemoveRound = (supersetId: string) => {
    Alert.alert("Remove Last Round?", "This removes the last set and its values from every exercise in the superset.", [
      { text: "Cancel", style: "cancel" },
      { text: "Remove Round", style: "destructive", onPress: () => runEdit({ kind: "removeRound", supersetId }) },
    ]);
  };
  const handleDeleteGroup = (supersetId: string) => {
    Alert.alert(
      "Delete All Exercises?",
      "This removes every exercise in this superset, recorded sets, and any associated duration timer.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete All",
          style: "destructive",
          onPress: () => runEdit({ kind: "deleteGroup", supersetId, confirmed: true }),
        },
      ],
    );
  };

  const handleOpenAddExerciseSheet = () => {
    setIsAddExerciseSheetOpen(true);
  };

  const handleAddExercises = (addedExercises: Exercise[]) => {
    if (!user?.uid || !activeWorkoutDraft) return;

    updateWorkout({
      sessionId: activeWorkoutDraft.sessionId,
      uid: user.uid,
      exercises: [...activeWorkoutDraft.exercises, ...addedExercises],
    });
    // Jump to the first of the newly added exercises.
    setCurrentExerciseIndex(activeWorkoutDraft.exercises.length);
    setIsWorkoutComplete(false);
  };

  const runEdit = (edit: ActiveWorkoutEdit) => {
    const error = editActiveWorkout(activeWorkoutDraft.sessionId, edit);
    if (error) Alert.alert("Unable to Edit Workout", error);
    return !error;
  };

  const handleDeleteExercise = (exerciseId: string) => {
    const exercise = activeWorkoutDraft.exercises.find((item) => item.id === exerciseId);
    const hasRecordedWork =
      workoutProgress?.[exerciseId]?.sets.length ||
      workoutProgress?.[exerciseId]?.completed ||
      exercise?.sets.some((set) => set.completed) ||
      durationSetTimer?.exerciseId === exerciseId;
    if (hasRecordedWork) {
      Alert.alert(
        "Delete Exercise?",
        "This removes the exercise and its recorded sets. Any timer on this exercise will be canceled.",
        [
          { text: "Cancel", style: "cancel" },
          {
            text: "Delete",
            style: "destructive",
            onPress: () => runEdit({ kind: "deleteExercise", exerciseId, confirmed: true }),
          },
        ],
      );
    } else runEdit({ kind: "deleteExercise", exerciseId });
  };

  const handleChangeMetricType = (exerciseId: string, metricType: ExerciseMetricType) => {
    if (!user?.uid || !activeWorkoutDraft) return;

    const exercise = activeWorkoutDraft.exercises.find((item) => item.id === exerciseId);
    if (exercise?.supersetId) {
      if (
        workoutProgress?.[exerciseId]?.sets.length ||
        workoutProgress?.[exerciseId]?.completed ||
        exercise.sets.some((set) => set.completed) ||
        durationSetTimer?.exerciseId === exerciseId
      ) {
        Alert.alert(
          "Metric Unavailable",
          "A started exercise’s metric cannot be changed while it is in a superset.",
        );
        return;
      }
      Alert.alert(
        "Change Metric?",
        "This clears this exercise’s values while preserving the superset’s round count.",
        [
          { text: "Cancel", style: "cancel" },
          {
            text: "Change Metric",
            style: "destructive",
            onPress: () => runEdit({ kind: "changeMetric", exerciseId, metricType }),
          },
        ],
      );
      return;
    }

    const updatedExercises = activeWorkoutDraft.exercises.map((exercise) => {
      if (exerciseId === exercise.id) {
        return {
          ...withMetricType(exercise, metricType),
          sets: Array.from(
            { length: getStartingSetCount({ exerciseId: exercise.exerciseId, metricType }) },
            () => ({ id: `${uuidv4()}-set` }),
          ),
        };
      }
      return exercise;
    });

    updateWorkout({
      sessionId: activeWorkoutDraft.sessionId,
      uid: user.uid,
      exercises: updatedExercises,
    });

    if (!workoutProgress || !workoutProgress[exerciseId]) return;

    updateWorkoutProgress({
      exerciseId,
      sets: [],
      completed: false,
    });
  };

  const handleChangeExerciseUnit = (exerciseId: string, exerciseUnit: ExerciseUnit) => {
    if (!user?.uid || !activeWorkoutDraft) return;

    const updatedExercises = activeWorkoutDraft.exercises.map((exercise) => {
      if (exerciseId === exercise.id) {
        return withExerciseUnit(exercise, exerciseUnit);
      }
      return exercise;
    });

    updateWorkout({
      sessionId: activeWorkoutDraft.sessionId,
      uid: user.uid,
      exercises: updatedExercises,
    });

    if (!workoutProgress || !workoutProgress[exerciseId]) return;

    updateWorkoutProgress({
      exerciseId,
      sets: [],
      completed: false,
    });
  };

  const handleChangeExerciseNotes = (note: string, exerciseId: string) => {
    if (!user?.uid || !activeWorkoutDraft) return;

    updateWorkout({
      sessionId: activeWorkoutDraft.sessionId,
      uid: user.uid,
      exercises: activeWorkoutDraft.exercises.map((exercise) => {
        if (exerciseId === exercise.id) {
          return {
            ...exercise,
            notes: note,
          };
        } else {
          return exercise;
        }
      }),
    });
  };

  const handleChangeWorkoutName = (name: string) => {
    if (!user?.uid || !activeWorkoutDraft) return;
    updateWorkout({
      sessionId: activeWorkoutDraft.sessionId,
      uid: user.uid,
      exercises: activeWorkoutDraft.exercises,
      name,
    });
  };

  const handleChangeWorkoutNotes = (note: string) => {
    if (!user?.uid || !activeWorkoutDraft) return;
    setWorkoutNotes(note);
    updateWorkout({
      sessionId: activeWorkoutDraft.sessionId,
      uid: user.uid,
      exercises: activeWorkoutDraft.exercises,
      notes: note,
    });
  };

  return (
    <View style={{ flex: 1 }}>
      <KeyboardAvoidingView
        style={{
          flex: 1,
          backgroundColor: Colors.background.primary,
          position: "relative",
        }}
        behavior="padding"
      >
        {isDropdownOpened && (
          <View
            style={{
              backgroundColor: Colors.background.primary,
              opacity: 0.8,
              position: "absolute",
              top: 0,
              bottom: 0,
              left: 0,
              right: 0,
              zIndex: 100,
            }}
          />
        )}

        <ThemedView style={styles.container}>
          <View
            style={{
              paddingHorizontal: 24,
              gap: 12,
              paddingBottom: 15,
              borderBottomWidth: 1,
              borderBottomColor: Colors.cardBorder,
            }}
          >
            <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 12 }}>
              <View style={{ flex: 1, gap: 3 }}>
                <ThemedText
                  style={{
                    fontFamily: Typography.family.secondary.regular,
                    fontSize: 10,
                    letterSpacing: 1,
                    color: Colors.icon,
                  }}
                >
                  ACTIVE WORKOUT
                </ThemedText>
                <ThemedText style={{ fontFamily: Typography.family.primary.bold, fontSize: 14 }} numberOfLines={1}>
                  {displayWorkoutName}
                </ThemedText>
              </View>

              <View style={{ flexDirection: "row", gap: 10 }}>
                <TourTarget id={ACTIVE_WORKOUT_TOUR_TARGETS.timer} style={styles.tourTarget}>
                  <View style={styles.timeContainer}>
                    <Animated.View
                      style={[
                        { height: 6, width: 6, borderRadius: 3, backgroundColor: Colors.accent.primary },
                        animatedStyle,
                      ]}
                    />
                    <StopwatchDisplay hours={hours} minutes={minutes} seconds={seconds} />
                  </View>
                </TourTarget>
                <TourTarget id={ACTIVE_WORKOUT_TOUR_TARGETS.headerMenu} style={styles.tourTarget}>
                  <DropdownMenu
                    onClose={() => setIsDropdownOpened((prev) => !prev)}
                    renderTriggerItem={<MaterialIcons name="more-horiz" size={22} color={Colors.icon} />}
                    options={dropDownOptions}
                    menuOptionsCustomStyles={{
                      optionsContainer: { width: 125 },
                    }}
                    menuTriggerStyle={styles.iconContainer}
                  />
                </TourTarget>
              </View>
            </View>
            {activeWorkoutDraft.exercises.length ? (
              <View style={{ gap: 5 }}>
                <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                  <ThemedText
                    style={{
                      fontFamily: Typography.family.secondary.regular,
                      fontSize: 10,
                      letterSpacing: 1,
                      color: Colors.icon,
                    }}
                  >
                    PROGRESS
                  </ThemedText>
                  <ThemedText
                    style={{
                      fontFamily: Typography.family.secondary.semibold,
                      fontSize: 10,
                      color: Colors.accent.primary,
                    }}
                  >
                    {completedExercises} / {activeWorkoutDraft.exercises.length} Exercises
                  </ThemedText>
                </View>

                <View>
                  <Progressbar percentage={(completedExercises / activeWorkoutDraft.exercises.length) * 100} />
                </View>
              </View>
            ) : null}
          </View>
          <ScrollView
            showsVerticalScrollIndicator={false}
            ref={scrollViewRef}
            contentContainerStyle={{ paddingBottom: WORKOUT_KEYBOARD_TOOLBAR_SPACE + 64 }}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            onScroll={(event) => trackScrollOffset(event.nativeEvent.contentOffset.y)}
            scrollEventThrottle={16}
          >
            <View style={styles.exercisesContainer}>
              {workoutNotes ? (
                <TouchableOpacity
                  activeOpacity={0.85}
                  style={styles.workoutNotePreviewCard}
                  onPress={() => setIsWorkoutNoteSheetVisible(true)}
                >
                  <View style={styles.workoutNotePreviewIcon}>
                    <FontAwesome5 name="sticky-note" size={11} color={Colors.accent.primary} />
                  </View>

                  <View style={styles.workoutNotePreviewCopy}>
                    <ThemedText style={styles.workoutNotePreviewLabel}>WORKOUT NOTE</ThemedText>
                    <ThemedText style={styles.workoutNotePreviewText}>{workoutNotes}</ThemedText>
                  </View>
                </TouchableOpacity>
              ) : null}

              {activeWorkoutDraft.exercises[currentExerciseIndex] && (
                <CurrentWorkoutCard
                  exercise={activeWorkoutDraft.exercises[currentExerciseIndex]}
                  index={currentExerciseIndex + 1}
                  lastWorkouts={lastWorkouts[getExerciseId(currentExercise) ?? ""]}
                  supersetLabel={currentSupersetLabel}
                  onConfigureRest={
                    currentExercise.metricType !== "completion"
                      ? () => setRestExerciseId(currentExercise.id)
                      : undefined
                  }
                  onCreateSuperset={
                    eligibleExercises.some((exercise) => exercise.id === currentExercise?.id)
                      ? () => setSupersetSourceId(currentExercise.id)
                      : undefined
                  }
                  onAddRound={
                    currentExercise?.supersetId
                      ? () => runEdit({ kind: "addRound", supersetId: currentExercise.supersetId! })
                      : undefined
                  }
                  setIsNotesSheetVisible={setIsNotesSheetVisible}
                  onDeleteExercise={handleDeleteExercise}
                  onChangeExerciseUnit={handleChangeExerciseUnit}
                  onChangeMetricType={handleChangeMetricType}
                  scrollToTop={() => scrollViewRef.current?.scrollTo({ y: 0, animated: true })}
                />
              )}

              {activeWorkoutDraft.exercises.length ? (
                <TourTarget id={ACTIVE_WORKOUT_TOUR_TARGETS.allExercises} style={styles.allExercisesTourTarget}>
                  <View
                    style={{
                      backgroundColor: Colors.background.secondary,
                      borderWidth: 2,
                      borderColor: Colors.inputBorder,
                      borderRadius: 16,
                      overflow: "hidden",
                    }}
                  >
                    <View
                      style={{
                        flexDirection: "row",
                        justifyContent: "space-between",
                        paddingHorizontal: 20,
                        paddingVertical: 16,
                        borderBottomColor: Colors.inputBorder,
                        borderBottomWidth: 1,
                      }}
                    >
                      <ThemedText
                        style={{
                          fontFamily: Typography.family.secondary.regular,
                          fontSize: 12,
                          color: Colors.icon,
                          letterSpacing: 1,
                        }}
                      >
                        ALL EXERCISES
                      </ThemedText>

                      <TourTarget id={ACTIVE_WORKOUT_TOUR_TARGETS.addExercise} style={styles.tourTarget}>
                        <TouchableOpacity
                          style={{ flexDirection: "row", gap: 3, alignItems: "center" }}
                          hitSlop={15}
                          onPress={handleOpenAddExerciseSheet}
                        >
                          <Entypo name="plus" size={12} color={Colors.accent.primary} />
                          <ThemedText
                            style={{
                              fontFamily: Typography.family.secondary.regular,
                              fontSize: 12,
                              color: Colors.accent.primary,
                              letterSpacing: 1,
                            }}
                          >
                            EXERCISE
                          </ThemedText>
                        </TouchableOpacity>
                      </TourTarget>
                    </View>
                    <View>
                      {groups.map((group) => {
                        const rows = group.exercises.map((exercise, memberIndex) => {
                          const index = activeWorkoutDraft.exercises.findIndex((item) => item.id === exercise.id);
                          return (
                            <NextExerciseItem
                              key={exercise.id}
                              exercise={exercise}
                              supersetLabel={
                                group.kind === "superset" ? `${group.label}${memberIndex + 1}` : undefined
                              }
                              onCreateSuperset={
                                eligibleExercises.some((item) => item.id === exercise.id)
                                  ? () => setSupersetSourceId(exercise.id)
                                  : undefined
                              }
                              setsCompleted={workoutProgress?.[exercise.id]?.sets.length ?? 0}
                              onDeleteExercise={handleDeleteExercise}
                              index={index + 1}
                              isNext={index === upcomingExerciseIndex && index !== currentExerciseIndex}
                              isActive={currentExerciseIndex === index}
                              isCompleted={!!workoutProgress?.[exercise.id]?.completed}
                              onPress={() => setCurrentExerciseIndex(index)}
                              isLastExercise={
                                group.kind === "superset"
                                  ? false
                                  : exercise.id === groups[groups.length - 1].exercises[0].id
                              }
                            />
                          );
                        });
                        if (group.kind === "exercise") return <View key={group.id}>{rows}</View>;
                        const progress = getSupersetProgress(group.exercises, workoutProgress);
                        return (
                          <ActiveSupersetGroup
                            key={group.id}
                            label={group.label}
                            restSeconds={group.exercises[0].supersetRestSeconds}
                            onConfigureRest={() => setRestExerciseId(group.exercises[0].id)}
                            {...progress}
                            canRemoveRound={canRemoveRound(group.exercises)}
                            onAddExercises={
                              group.exercises.every(isUnstarted)
                                ? () => setSupersetSourceId(group.exercises[0].id)
                                : undefined
                            }
                            onRemoveRound={() => handleRemoveRound(group.supersetId)}
                            onSeparate={() => runEdit({ kind: "separate", supersetId: group.supersetId })}
                            onDelete={() => handleDeleteGroup(group.supersetId)}
                          >
                            {rows}
                          </ActiveSupersetGroup>
                        );
                      })}
                    </View>
                  </View>
                </TourTarget>
              ) : (
                <View
                  style={{
                    borderRadius: 16,
                    borderColor: Colors.accent.primary,
                    alignItems: "center",
                    paddingVertical: 16,
                    paddingHorizontal: 24,
                    gap: 15,
                  }}
                >
                  <View
                    style={{
                      width: 48,
                      height: 48,
                      borderRadius: 24,
                      backgroundColor: Colors.background.secondary,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <FontAwesome5 name="dumbbell" size={18} color={Colors.accent.primary} />
                  </View>
                  <View style={{ gap: 5 }}>
                    <ThemedText
                      style={{ fontFamily: Typography.family.primary.bold, fontSize: 20, textAlign: "center" }}
                    >
                      No exercises yet.
                    </ThemedText>
                    <ThemedText style={{ color: Colors.icon, fontSize: 12, textAlign: "center" }}>
                      Add exercises as you go
                    </ThemedText>
                  </View>

                  <TouchableOpacity
                    style={{
                      flexDirection: "row",
                      gap: 5,
                      borderColor: Colors.accent.primary,
                      borderWidth: 1,
                      borderRadius: Border.radius.md,
                      paddingVertical: 12,
                      width: "100%",
                      justifyContent: "center",
                      alignItems: "center",
                    }}
                    onPress={handleOpenAddExerciseSheet}
                  >
                    <Entypo name="plus" size={12} color={Colors.accent.primary} />
                    <ThemedText style={{ color: Colors.accent.primary, fontSize: 12 }}>Add Exercise</ThemedText>
                  </TouchableOpacity>
                </View>
              )}

              <View style={styles.footerContainer}>
                <TourTarget id={ACTIVE_WORKOUT_TOUR_TARGETS.completeWorkout} style={styles.tourTarget}>
                  <ThemedButton
                    testID="complete-workout-button"
                    title="COMPLETE WORKOUT"
                    onPress={handleCompleteWorkout}
                    disabled={!isWorkoutComplete || isLoggingWorkout}
                    isLoading={isLoggingWorkout}
                  />
                </TourTarget>
              </View>
            </View>
          </ScrollView>
        </ThemedView>

        {sourceGroup && (
          <CreateSupersetSheet
            members={sourceGroup.exercises}
            exercises={eligibleExercises}
            emptyMessage="Only ungrouped exercises with no completed sets or duration timer can be added. Add another exercise outside this picker if needed."
            onClose={() => setSupersetSourceId(null)}
            onConfirm={(exerciseIds, fillMissingSets) => {
              const edit: ActiveWorkoutEdit =
                sourceGroup.kind === "superset"
                  ? { kind: "addToSuperset", supersetId: sourceGroup.supersetId, exerciseIds, fillMissingSets }
                  : {
                      kind: "createSuperset",
                      exerciseIds: [sourceGroup.exercises[0].id, ...exerciseIds],
                      fillMissingSets,
                    };
              if (runEdit(edit)) setSupersetSourceId(null);
            }}
          />
        )}
        {isNotesSheetVisible && activeWorkoutDraft.exercises[currentExerciseIndex] && (
          <ExerciseNoteSheet
            name={activeWorkoutDraft.exercises[currentExerciseIndex].name}
            initialValue={activeWorkoutDraft.exercises[currentExerciseIndex].notes}
            onClose={() => setIsNotesSheetVisible(false)}
            onSave={(note) =>
              handleChangeExerciseNotes(note, activeWorkoutDraft.exercises[currentExerciseIndex].id)
            }
          />
        )}

        {isManualTimerSheetVisible && !isWorkoutComplete && (
          <RestTimerSheet mode="manual" name="Manual timer" isSuperset={false}
            onSave={(seconds) => { if (seconds !== undefined) useWorkoutStore.getState().startManualTimer(seconds); }}
            onClose={() => setIsManualTimerSheetVisible(false)} />
        )}
        {restExercise && (
          <RestTimerSheet
            name={restGroup?.kind === "superset" ? `Superset ${restGroup.label}` : restExercise.name}
            seconds={restExercise.supersetId ? restExercise.supersetRestSeconds : restExercise.restSeconds}
            isSuperset={!!restExercise.supersetId}
            onSave={(seconds) => {
              const draft = useWorkoutStore.getState().activeWorkoutDraft;
              if (!draft || draft.sessionId !== activeWorkoutDraft.sessionId) return;
              updateWorkout({ sessionId: draft.sessionId, uid: draft.uid,
                exercises: configureRestTimer(draft.exercises, restExercise.id, seconds) });
            }}
            onClose={() => setRestExerciseId(null)}
          />
        )}
        {isAddExerciseSheetOpen && (
          <AddExerciseSheet
            onClose={() => {
              setIsAddExerciseSheetOpen(false);
            }}
            onAdd={handleAddExercises}
            recoveryFirst={activeWorkoutDraft?.workoutType === "recovery"}
          />
        )}
        {isWorkoutNameSheetVisible && (
          <WorkoutNameSheet
            title="Edit Workout Name"
            initialValue={displayWorkoutName}
            onClose={() => setIsWorkoutNameSheetVisible(false)}
            onSave={handleChangeWorkoutName}
          />
        )}
        {isWorkoutNoteSheetVisible && (
          <WorkoutNoteSheet
            workoutName={displayWorkoutName}
            initialValue={workoutNotes}
            onClose={() => setIsWorkoutNoteSheetVisible(false)}
            onSave={handleChangeWorkoutNotes}
          />
        )}
      </KeyboardAvoidingView>
      {!isWorkoutComplete && !isLoggingWorkout && !isManualTimerSheetVisible && !restExerciseId
        && !supersetSourceId && !isAddExerciseSheetOpen && !isNotesSheetVisible
        && !isWorkoutNameSheetVisible && !isWorkoutNoteSheetVisible && (
        <FloatingWorkoutTimer timer={timer} remainingSeconds={remainingSeconds}
          onStart={() => setIsManualTimerSheetVisible(true)}
          onAdjust={useWorkoutStore.getState().adjustWorkoutTimer}
          onPause={useWorkoutStore.getState().pauseWorkoutTimer}
          onResume={useWorkoutStore.getState().resumeWorkoutTimer}
          onStop={useWorkoutStore.getState().stopWorkoutTimer} />
      )}
      <WorkoutKeyboardToolbar />
    </View>
  );
};

// Active Workout is a native full-screen modal, so it needs its own tour overlay and
// its own bottom sheet provider. Sheets from the app root would open behind it on iOS.
const ActiveWorkoutScreen = () => (
  <ModalScreenTourProvider>
    <BottomSheetModalProvider>
      <ActiveWorkout />
    </BottomSheetModalProvider>
  </ModalScreenTourProvider>
);

export default ActiveWorkoutScreen;

const styles = StyleSheet.create({
  container: {
    paddingTop: 54,
    flex: 1,
  },

  saveWaitingContainer: {
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 24,
    gap: 24,
  },

  saveWaitingCopy: {
    gap: 10,
  },

  saveWaitingTitle: {
    fontFamily: Typography.family.primary.bold,
    fontSize: 20,
    textAlign: "center",
  },

  saveWaitingText: {
    color: Colors.icon,
    fontSize: 14,
    textAlign: "center",
  },

  saveWaitingActions: {
    alignSelf: "stretch",
    gap: 8,
  },

  saveWaitingSecondaryButton: {
    alignItems: "center",
    paddingVertical: 14,
  },

  headerContainer: {
    flexDirection: "row",
    justifyContent: "space-between",
  },

  dropdownOptionsContainer: {
    backgroundColor: Colors.input,
    borderRadius: Border.radius.md,
    borderWidth: 1,
    borderColor: Colors.inputBorder,
    padding: 3,
    width: 100,
    zIndex: 101,
  },

  dropdownOptionContainer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 8,
  },

  dropdownOptionText: {
    fontSize: 12,
    color: Colors.gray,
    letterSpacing: 0.6,
  },

  lockedInCircle: {
    backgroundColor: Colors.accent.primary,
    height: 8,
    width: 8,
    borderRadius: 4,
  },

  lockedInText: {
    fontSize: 12,
    fontFamily: Typography.family.primary.semibold,
    color: Colors.accent.primary,
    letterSpacing: 1.8,
  },

  // Border radius here shapes the tour spotlight to match the wrapped element.
  tourTarget: {
    borderRadius: Border.radius.md,
  },

  allExercisesTourTarget: {
    borderRadius: 16,
  },

  timeContainer: {
    height: 40,
    backgroundColor: Colors.background.secondary,
    borderColor: Colors.cardBorder,
    borderWidth: 1,
    borderRadius: Border.radius.md,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 12,
    flexDirection: "row",
    gap: 8,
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

  timer: {
    fontFamily: Typography.family.secondary.semibold,
    fontSize: 60,
    letterSpacing: -1.5,
    textAlign: "center",
  },

  activeModeText: {
    fontFamily: Typography.family.primary.semibold,
    fontSize: 12,
    color: Colors.icon,
    letterSpacing: 1.8,
  },

  exercisesContainer: {
    paddingHorizontal: 12,
    paddingTop: 17,
    flex: 1,
    gap: 10,
  },

  nextExercisesContainer: {
    gap: 17,
    paddingVertical: 17,
    flexGrow: 1,
  },

  footerContainer: {
    paddingVertical: 20,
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
});
