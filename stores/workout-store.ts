import { clearPlannedReps, withShownReps } from "@/lib/utils/repRange";
import {
  addPointsToRun,
  getPaceSignature,
  getProgressFromSignature,
  getRunDistance,
  getRunElapsedMs,
  isRunOnSet,
  toMeters,
  type ActiveRun,
  type RunPoint,
} from "@/lib/utils/runTracker";
import { isRetryableSaveError } from "@/lib/utils/workoutSaveError";
import { getAutomaticRestSeconds, getTimerRemainingSeconds, isExerciseFinished, type WorkoutTimer } from "@/lib/utils/restTimer";
import { getCurrentSetIndex, getNextExerciseIndex } from "@/lib/utils/workoutProgression";
import { addExercisesToSuperset, createSuperset, separateSuperset, removeExerciseWithSuperset, addSupersetRound, removeLastSupersetRound } from "@/packages/shared/src/utils/supersets";
import type { ExerciseMetricType } from "@/packages/shared/src";
import { isAppUpdateRequired } from "./app-version-store";
import { queueCompletedWorkoutForAppleHealth } from "@/services/apple-health-service";
import { normalizeExerciseUnits, withMetricType } from "@/packages/shared/src/utils/exerciseUnits";
import {
  CompleteWorkoutRequest,
  CompleteWorkoutResponse,
  Exercise,
  ExerciseSet,
  SaveAsTemplateRequest,
  SaveAsTemplateResponse,
  WorkoutType,
} from "@/packages/shared/src";
import { cancelDurationTimerNotification } from "@/services/notification-service";
import { saveAsTemplate } from "@/services/template-service";
import { createCompleteWorkout } from "@/services/workout-service";
import type { ActiveWorkoutDraft, CrewWorkoutLink } from "@builtmode/shared/types/workout";
import { v4 as uuidv4 } from "uuid";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { mmkvStorage } from "./mmkv-storage-wrapper";

export type PersistedDurationSetTimerStatus = "running" | "paused" | "expired";

export type PersistedDurationSetTimer = {
  exerciseId: string;
  setId: string;
  status: PersistedDurationSetTimerStatus;
  startedAtMs: number | null;
  expiresAtMs: number | null;
  durationSeconds: number;
  pausedRemainingSeconds: number | null;
  notificationId?: string | null;
};

export type CompleteCurrentSetPayload = {
  workoutId: string;
  exerciseId: string;
  setId: string;
};

export type CompleteCurrentSetResult = {
  completedSet: boolean;
  completedExercise: boolean;
  completedWorkout: boolean;
};

const FINISH_RUN_FIRST = "Finish your run before deleting this exercise.";

const EMPTY_COMPLETE_CURRENT_SET_RESULT: CompleteCurrentSetResult = {
  completedSet: false,
  completedExercise: false,
  completedWorkout: false,
};

export interface WorkoutState {
  editActiveWorkout: (workoutId: string, edit: ActiveWorkoutEdit) => string | null;
  duration?: number;
  isLoggingWorkout: boolean;
  initialWorkout: {
    name: string;
    exercises: Exercise[];
    workoutType: WorkoutType;
    notes?: string;
    /** Set when this is a crew's weekly workout. */
    crewWorkout?: CrewWorkoutLink;
  } | null;
  activeWorkoutDraft: ActiveWorkoutDraft | null;
  workoutProgress: Record<string, { sets: ExerciseSet[]; completed: boolean }> | null;
  isWorkoutComplete: boolean;
  currentExerciseIndex: number;
  durationSetTimer: PersistedDurationSetTimer | null;
  workoutTimer: WorkoutTimer | null;
  activeRun: ActiveRun | null;
  /** Starts timing a run, or continues it when the set already has a time. */
  startRun: (payload: { exerciseId: string; setId: string; usesGps: boolean }) => void;
  pauseRun: () => void;
  resumeRun: () => void;
  /** Saves the run's time, and its distance when GPS measured one, to its set. */
  finishRun: () => void;
  addRunPoints: (points: RunPoint[]) => void;
  startManualTimer: (seconds: number) => void;
  adjustWorkoutTimer: (seconds: number) => void;
  pauseWorkoutTimer: () => void;
  resumeWorkoutTimer: () => void;
  stopWorkoutTimer: () => void;
  finishWorkoutTimer: () => void;
  attachTimerNotification: (id: string, revision: number, notificationId: string) => void;
  completeWorkoutResponse?: CompleteWorkoutResponse;
  startWorkout: (payload: {
    name: string;
    sessionId: string;
    uid: string;
    exercises: Exercise[];
    workoutType: WorkoutType;
    notes?: string;
    crewWorkout?: CrewWorkoutLink;
  }) => void;
  updateWorkout: (payload: {
    sessionId: string;
    uid: string;
    exercises: Exercise[];
    name?: string;
    notes?: string;
  }) => void;
  updateWorkoutProgress: (payload: { exerciseId: string; sets: ExerciseSet[]; completed?: boolean }) => void;
  completeCurrentSet: (payload: CompleteCurrentSetPayload) => CompleteCurrentSetResult;
  removeExerciseFromWorkoutProgress: (exerciseId: string) => void;
  setInitialWorkout: (
    payload: {
      name: string;
      exercises: Exercise[];
      workoutType: WorkoutType;
      notes?: string;
      crewWorkout?: CrewWorkoutLink;
    } | null,
  ) => void;
  setCurrentExerciseIndex: (value: number) => void;
  logWorkout: (duration: number) => Promise<CompleteWorkoutResponse | undefined>;
  /** Unlocks a finished workout that hasn't saved yet, so the user can keep training. */
  reopenFinishedWorkout: () => void;
  clearWorkout: () => void;
  saveWorkoutAsTemplate: (template: any, overwriteTemplateId?: string) => Promise<SaveAsTemplateResponse | undefined>;
  setIsWorkoutComplete: (value: boolean) => void;
  setDurationSetTimer: (timer: PersistedDurationSetTimer | null) => void;
}

export type ActiveWorkoutEdit =
  | { kind: "createSuperset"; exerciseIds: string[]; fillMissingSets: boolean }
  | { kind: "addToSuperset"; supersetId: string; exerciseIds: string[]; fillMissingSets: boolean }
  | { kind: "addRound" | "removeRound" | "separate"; supersetId: string }
  | { kind: "deleteGroup"; supersetId: string; confirmed?: boolean }
  | { kind: "deleteExercise"; exerciseId: string; confirmed?: boolean }
  | { kind: "changeMetric"; exerciseId: string; metricType: ExerciseMetricType };

/** Drops a run whose set was deleted or replaced. */
function keepRunWithSet(run: ActiveRun | null, exercises: Exercise[]): ActiveRun | null {
  const exercise = exercises.find((item) => item.id === run?.exerciseId);
  return exercise?.sets.some((set) => set.id === run?.setId) ? run : null;
}

/** Reconcile all session state in one write, preserving selection by ID when rows move. */
function reconcileActiveExercises(state: WorkoutState, exercises: Exercise[]): Partial<WorkoutState> {
  const progress: NonNullable<WorkoutState["workoutProgress"]> = {};
  for (const exercise of exercises) {
    const existing = state.workoutProgress?.[exercise.id];
    if (!existing) continue;
    const ids = new Set(exercise.sets.map((set) => set.id));
    const sets = existing.sets.filter((set) => ids.has(set.id));
    const completedIds = new Set(sets.map((set) => set.id));
    progress[exercise.id] = { sets, completed: exercise.sets.length > 0 && exercise.sets.every((set) => completedIds.has(set.id)) };
  }
  const currentId = state.activeWorkoutDraft?.exercises[state.currentExerciseIndex]?.id;
  const preservedIndex = exercises.findIndex((exercise) => exercise.id === currentId);
  const fallback = Math.max(0, Math.min(state.currentExerciseIndex, exercises.length - 1));
  const currentExerciseIndex = preservedIndex >= 0 ? preservedIndex
    : (getNextExerciseIndex(exercises, progress, fallback) ?? fallback);
  const timer = state.durationSetTimer;
  const keepTimer = timer && exercises.some((exercise) => exercise.id === timer.exerciseId
    && exercise.sets.some((set) => set.id === timer.setId));
  if (timer?.notificationId && !keepTimer) {
    void cancelDurationTimerNotification(timer.notificationId).catch((error) => console.warn("Unable to cancel removed set timer", error));
  }
  const completed = exercises.length > 0 && exercises.every((exercise) => progress[exercise.id]?.completed);
  const restTimer = state.workoutTimer;
  // A superset's rest belongs to the whole group, so it survives losing the member that started it.
  const keepRest = restTimer && !completed && (restTimer.kind === "manual" || exercises.some((exercise) =>
    exercise.supersetId === restTimer.supersetId && (restTimer.supersetId || exercise.id === restTimer.exerciseId)));
  if (!keepRest) cancelWorkoutTimerNotification(restTimer);
  return {
    workoutTimer: keepRest ? restTimer : null,
    activeWorkoutDraft: { ...state.activeWorkoutDraft!, exercises, lastEditedAtMs: Date.now() },
    workoutProgress: progress,
    currentExerciseIndex,
    isWorkoutComplete: exercises.length > 0 && exercises.every((exercise) => progress[exercise.id]?.completed),
    durationSetTimer: keepTimer ? timer : null,
    activeRun: keepRunWithSet(state.activeRun, exercises),
  };
}

function cancelWorkoutTimerNotification(timer: WorkoutTimer | null) {
  if (timer?.notificationId) {
    void cancelDurationTimerNotification(timer.notificationId).catch((error) =>
      console.warn("Unable to cancel workout timer notification", error));
  }
}

/** A run's time and pace are results, so repeating, copying or saving a workout as a template starts without them. */
function withoutDistanceTimes(exercise: Exercise): Exercise {
  if (exercise.metricType !== "distance") return exercise;
  return {
    ...exercise,
    sets: exercise.sets.map(({ durationSec: _durationSec, paceSignature: _paceSignature, ...set }) => set),
  };
}

/** Where a run's pace notes start. Undefined when the whole run can't be measured, so it gets no pace signature. */
function getStartingProgress(set: ExerciseSet, usesGps: boolean, distanceMeters: number): ActiveRun["progress"] {
  if (!usesGps) return undefined;
  if (!set.durationSec) return [];
  if (!set.paceSignature || !distanceMeters) return undefined;
  return getProgressFromSignature(set.paceSignature, distanceMeters, set.durationSec * 1000);
}

export const useWorkoutStore = create<WorkoutState>()(
  persist(
    (set, get) => ({
      isLoggingWorkout: false,
      initialWorkout: null,
      activeWorkoutDraft: null,
      workoutProgress: null,
      isWorkoutComplete: false,
      currentExerciseIndex: 0,
      durationSetTimer: null,
      workoutTimer: null,
      activeRun: null,

      startRun: ({ exerciseId, setId, usesGps }) => {
        if (isRunOnSet(get().activeRun, exerciseId, setId)) return;
        // Only one run is timed at a time, so keep what the other one recorded.
        get().finishRun();
        const { activeWorkoutDraft, workoutTimer } = get();
        const exercise = activeWorkoutDraft?.exercises.find((item) => item.id === exerciseId);
        const runSet = exercise?.sets.find((item) => item.id === setId);
        if (!exercise || !runSet) return;

        if (workoutTimer?.kind === "rest") get().stopWorkoutTimer();
        // Without a time, the set's distance is only what the user planned to run.
        const isContinuing = Boolean(runSet.durationSec);
        const distanceMeters = isContinuing ? toMeters(runSet.distanceMiles ?? 0, exercise.units) : 0;
        set({
          activeRun: {
            exerciseId,
            setId,
            usesGps,
            startedAtMs: Date.now(),
            previousElapsedMs: (runSet.durationSec ?? 0) * 1000,
            distanceMeters,
            lastPoint: null,
            progress: getStartingProgress(runSet, usesGps, distanceMeters),
          },
        });
      },

      pauseRun: () => {
        const run = get().activeRun;
        if (!run || run.startedAtMs === null) return;
        set({ activeRun: { ...run, startedAtMs: null, previousElapsedMs: getRunElapsedMs(run), lastPoint: null } });
      },

      resumeRun: () => {
        const run = get().activeRun;
        if (!run || run.startedAtMs !== null) return;
        set({ activeRun: { ...run, startedAtMs: Date.now() } });
      },

      finishRun: () => {
        const { activeRun: run, activeWorkoutDraft } = get();
        if (!run) return;
        const exercises = activeWorkoutDraft?.exercises.map((exercise) => {
          if (exercise.id !== run.exerciseId) return exercise;
          const distance = run.usesGps ? getRunDistance(run, exercise.units) : 0;
          const paceSignature = getPaceSignature(run);
          const result = {
            durationSec: Math.max(1, Math.floor(getRunElapsedMs(run) / 1000)),
            ...(distance > 0 && { distanceMiles: distance }),
            ...(paceSignature && { paceSignature }),
          };
          return {
            ...exercise,
            sets: exercise.sets.map((item) => {
              if (item.id !== run.setId) return item;
              // The old signature no longer matches a run that was continued or started again.
              const { paceSignature: _oldSignature, ...set } = item;
              return { ...set, ...result };
            }),
          };
        });
        set({
          activeRun: null,
          ...(activeWorkoutDraft && exercises && { activeWorkoutDraft: { ...activeWorkoutDraft, exercises } }),
        });
      },

      addRunPoints: (points) => {
        const run = get().activeRun;
        if (!run) return;
        const updatedRun = addPointsToRun(run, points);
        if (updatedRun !== run) set({ activeRun: updatedRun });
      },

      startManualTimer: (seconds) => {
        const state = get();
        const draft = state.activeWorkoutDraft;
        if (!draft || draft.status !== "active" || state.isWorkoutComplete || state.isLoggingWorkout) return;
        if (!Number.isSafeInteger(seconds) || seconds <= 0) return;
        cancelWorkoutTimerNotification(state.workoutTimer);
        set({ workoutTimer: { id: uuidv4(), revision: 0, workoutId: draft.sessionId,
          kind: "manual", label: "Manual timer", endsAtMs: Date.now() + seconds * 1000, pausedSeconds: 0,
          totalSeconds: seconds } });
      },

      adjustWorkoutTimer: (seconds) => {
        const timer = get().workoutTimer;
        if (!timer || !Number.isSafeInteger(seconds)) return;
        const now = Date.now();
        const remaining = getTimerRemainingSeconds(timer, now);
        if (remaining <= 0 || remaining + seconds <= 0) { get().stopWorkoutTimer(); return; }
        cancelWorkoutTimerNotification(timer);
        set({ workoutTimer: { ...timer, revision: timer.revision + 1, notificationId: null,
          endsAtMs: timer.endsAtMs === null ? null : timer.endsAtMs + seconds * 1000,
          pausedSeconds: timer.endsAtMs === null ? remaining + seconds : 0,
          totalSeconds: timer.totalSeconds === undefined ? undefined : timer.totalSeconds + seconds } });
      },

      pauseWorkoutTimer: () => {
        const timer = get().workoutTimer;
        if (!timer || timer.endsAtMs === null) return;
        const remaining = getTimerRemainingSeconds(timer);
        if (!remaining) { get().stopWorkoutTimer(); return; }
        cancelWorkoutTimerNotification(timer);
        set({ workoutTimer: { ...timer, revision: timer.revision + 1, notificationId: null,
          endsAtMs: null, pausedSeconds: remaining } });
      },

      resumeWorkoutTimer: () => {
        const timer = get().workoutTimer;
        if (!timer || timer.endsAtMs !== null) return;
        set({ workoutTimer: { ...timer, revision: timer.revision + 1,
          endsAtMs: Date.now() + timer.pausedSeconds * 1000, pausedSeconds: 0 } });
      },

      stopWorkoutTimer: () => {
        cancelWorkoutTimerNotification(get().workoutTimer);
        set({ workoutTimer: null });
      },

      // A timer that ran out keeps its notification: it may be about to ring in the background.
      finishWorkoutTimer: () => set({ workoutTimer: null }),

      attachTimerNotification: (id, revision, notificationId) => {
        const timer = get().workoutTimer;
        if (timer?.id === id && timer.revision === revision && timer.endsAtMs !== null
          && getTimerRemainingSeconds(timer) > 0 && !timer.notificationId) {
          set({ workoutTimer: { ...timer, notificationId } });
        } else {
          // A schedule request may finish after pause, replacement, expiry, or exit.
          void cancelDurationTimerNotification(notificationId).catch((error) =>
            console.warn("Unable to cancel stale timer notification", error));
        }
      },

      editActiveWorkout: (workoutId, edit) => {
        const state = get();
        const draft = state.activeWorkoutDraft;
        if (!draft || draft.sessionId !== workoutId || draft.status !== "active" || state.isLoggingWorkout) {
          return "This workout is no longer available for editing.";
        }
        const hasProgress = (exercise: Exercise) => Boolean(state.workoutProgress?.[exercise.id]?.sets.length
          || state.workoutProgress?.[exercise.id]?.completed || exercise.sets.some((set) => set.completed));
        const hasTimer = (exercise: Exercise) => state.durationSetTimer?.exerciseId === exercise.id
          || state.activeRun?.exerciseId === exercise.id;
        const members = "supersetId" in edit ? draft.exercises.filter((exercise) => exercise.supersetId === edit.supersetId) : [];
        if ("supersetId" in edit && members.length < 2) return "This superset no longer exists.";
        const createSetId = () => `${uuidv4()}-set`;
        let exercises = draft.exercises;
        try {
          switch (edit.kind) {
            case "createSuperset":
            case "addToSuperset": {
              const selected = edit.exerciseIds.map((id) => exercises.find((exercise) => exercise.id === id));
              if (selected.some((exercise) => !exercise || exercise.supersetId || hasProgress(exercise) || hasTimer(exercise))) {
                return "Choose ungrouped exercises with no completed sets or duration timer.";
              }
              if (members.some((exercise) => hasProgress(exercise) || hasTimer(exercise))) {
                return "Exercises can’t be added after a superset has started.";
              }
              const options = { exerciseIds: edit.exerciseIds,
                ...(edit.fillMissingSets ? { fillMissingSets: { createSetId } } : {}) };
              exercises = edit.kind === "createSuperset"
                ? createSuperset(exercises, { ...options, supersetId: uuidv4() })
                : addExercisesToSuperset(exercises, { ...options, supersetId: edit.supersetId });
              break;
            }
            case "addRound":
              exercises = addSupersetRound(exercises, edit.supersetId, createSetId);
              break;
            case "removeRound":
              if (members.some((exercise) => {
                const last = exercise.sets[exercise.sets.length - 1];
                return last?.completed || state.workoutProgress?.[exercise.id]?.sets.some((set) => set.id === last?.id)
                  || (state.durationSetTimer?.exerciseId === exercise.id && state.durationSetTimer.setId === last?.id)
                  || isRunOnSet(state.activeRun, exercise.id, last?.id);
              })) return "A round with a completed set or duration timer cannot be removed.";
              exercises = removeLastSupersetRound(exercises, edit.supersetId);
              break;
            case "separate":
              exercises = separateSuperset(exercises, edit.supersetId);
              break;
            case "deleteGroup":
              if (!edit.confirmed) return "Confirm deletion of the superset’s exercises first.";
              if (members.some((exercise) => exercise.id === state.activeRun?.exerciseId)) return FINISH_RUN_FIRST;
              exercises = exercises.filter((exercise) => exercise.supersetId !== edit.supersetId);
              break;
            case "deleteExercise": {
              const exercise = exercises.find((item) => item.id === edit.exerciseId);
              if (!exercise) return "This exercise no longer exists.";
              if (state.activeRun?.exerciseId === exercise.id) return FINISH_RUN_FIRST;
              if ((hasProgress(exercise) || hasTimer(exercise)) && !edit.confirmed) return "Confirm deletion of recorded work first.";
              exercises = removeExerciseWithSuperset(exercises, edit.exerciseId);
              break;
            }
            case "changeMetric": {
              const exercise = exercises.find((item) => item.id === edit.exerciseId);
              if (!exercise?.supersetId) return "This exercise is no longer in a superset.";
              if (hasProgress(exercise) || hasTimer(exercise)) return "A started exercise’s metric cannot be changed while it is in a superset.";
              exercises = exercises.map((item) => item.id !== exercise.id ? item : { ...withMetricType(item, edit.metricType),
                sets: item.sets.map(() => ({ id: createSetId() })) });
              break;
            }
          }
          set(reconcileActiveExercises(state, exercises));
          return null;
        } catch (error) {
          return error instanceof Error ? error.message : "Unable to edit this superset.";
        }
      },

      startWorkout: ({ name, sessionId, uid, exercises, workoutType, notes, crewWorkout }) => {
        // Existing drafts may finish; no new session may start under a required policy.
        if (isAppUpdateRequired()) return;
        const activeWorkout: ActiveWorkoutDraft = {
          name,
          sessionId,
          uid,
          exercises: exercises.map(normalizeExerciseUnits).map(clearPlannedReps),
          startedAtMs: Date.now(),
          status: "active",
          lastEditedAtMs: Date.now(),
          workoutType,
          notes,
          crewWorkout,
        };

        get().stopWorkoutTimer();
        set({
          activeRun: null,
          activeWorkoutDraft: activeWorkout,
        });
      },

      updateWorkout: ({ sessionId, uid, exercises, name, notes }) => {
        set({
          activeRun: keepRunWithSet(get().activeRun, exercises),
          activeWorkoutDraft: {
            ...get().activeWorkoutDraft,
            sessionId,
            uid,
            exercises: exercises.map(normalizeExerciseUnits),
            startedAtMs: get().activeWorkoutDraft?.startedAtMs ?? Date.now(),
            status: "active",
            lastEditedAtMs: Date.now(),
            name: name === undefined ? get().activeWorkoutDraft?.name : name,
            notes: notes === undefined ? get().activeWorkoutDraft?.notes : notes,
          },
        });
      },

      setInitialWorkout: (payload) =>
        set({
          initialWorkout: payload
            ? {
                name: payload.name,
                workoutType: payload.workoutType,
                exercises: payload.exercises.map(normalizeExerciseUnits).map(withoutDistanceTimes),
                notes: payload.notes,
                crewWorkout: payload.crewWorkout,
              }
            : null,
        }),

      updateWorkoutProgress: ({ exerciseId, sets, completed = false }) => {
        const workoutProgress = get().workoutProgress;
        const updatedWorkoutProgress = {
          ...workoutProgress,
          [exerciseId]: {
            sets,
            completed,
          },
        };

        const isWorkoutComplete =
          get().activeWorkoutDraft?.exercises.every(
            (exercise) =>
              updatedWorkoutProgress[exercise.id] && updatedWorkoutProgress[exercise.id].completed === true,
          ) ?? false;

        if (isWorkoutComplete) get().stopWorkoutTimer();
        set({
          workoutProgress: updatedWorkoutProgress,
          isWorkoutComplete,
        });
      },

      completeCurrentSet: ({ workoutId, exerciseId, setId }) => {
        const { activeWorkoutDraft, currentExerciseIndex, workoutProgress, durationSetTimer } = get();

        if (!activeWorkoutDraft || activeWorkoutDraft.sessionId !== workoutId
          || activeWorkoutDraft.status !== "active" || get().isLoggingWorkout) {
          return EMPTY_COMPLETE_CURRENT_SET_RESULT;
        }

        const currentExercise = activeWorkoutDraft.exercises[currentExerciseIndex];

        /*
         * The IDs in the action must still describe the set currently shown.
         * This prevents a delayed or repeated Live Activity tap from completing
         * a newer set after the UI has already advanced.
         */
        if (!currentExercise || currentExercise.id !== exerciseId) {
          return EMPTY_COMPLETE_CURRENT_SET_RESULT;
        }

        const currentExerciseProgress = workoutProgress?.[exerciseId];

        if (currentExerciseProgress?.completed) {
          return EMPTY_COMPLETE_CURRENT_SET_RESULT;
        }

        const completedSets = currentExerciseProgress?.sets ?? [];
        const currentSet = currentExercise.sets[getCurrentSetIndex(currentExercise, workoutProgress)];

        // A run has to be finished first, so its time and distance are saved with the set.
        if (!currentSet || currentSet.id !== setId || isRunOnSet(get().activeRun, exerciseId, setId)) {
          return EMPTY_COMPLETE_CURRENT_SET_RESULT;
        }

        // Save the reps on screen, even if last time's reps haven't loaded yet.
        const completedSet = withShownReps(currentExercise, currentSet);
        const exercises = activeWorkoutDraft.exercises.map((exercise) =>
          completedSet === currentSet || exercise.id !== exerciseId ? exercise : {
            ...exercise, sets: exercise.sets.map((item) => (item.id === setId ? completedSet : item)),
          });

        const updatedSets = [...completedSets, completedSet];
        const updatedSetIds = new Set(updatedSets.map((completedSet) => completedSet.id));
        const completedExercise =
          currentExercise.sets.length > 0 &&
          currentExercise.sets.every((exerciseSet) => updatedSetIds.has(exerciseSet.id));

        const updatedWorkoutProgress: Record<string, { sets: ExerciseSet[]; completed: boolean }> = {
          ...(workoutProgress ?? {}),
          [exerciseId]: {
            sets: updatedSets,
            completed: completedExercise,
          },
        };

        const completedWorkout =
          activeWorkoutDraft.exercises.length > 0 &&
          activeWorkoutDraft.exercises.every(
            (exercise) => updatedWorkoutProgress[exercise.id]?.completed === true,
          );

        const nextExerciseIndex = completedWorkout ? currentExerciseIndex
          : (getNextExerciseIndex(activeWorkoutDraft.exercises, updatedWorkoutProgress, currentExerciseIndex)
            ?? currentExerciseIndex);

        const shouldClearDurationSetTimer =
          durationSetTimer?.exerciseId === exerciseId && durationSetTimer.setId === setId;

        if (shouldClearDurationSetTimer && durationSetTimer?.notificationId) {
          void cancelDurationTimerNotification(durationSetTimer.notificationId).catch((error) => {
            console.error("Failed to cancel duration timer notification:", error);
          });
        }

        const seconds = getAutomaticRestSeconds(activeWorkoutDraft.exercises, exerciseId, setId, updatedWorkoutProgress);
        let workoutTimer = get().workoutTimer;
        // Finishing an exercise early ends its own rest. A manual timer keeps running.
        const restBelongsToExercise = workoutTimer?.kind === "rest" && (currentExercise.supersetId
          ? workoutTimer.supersetId === currentExercise.supersetId : workoutTimer.exerciseId === exerciseId);
        const endsOwnRest = restBelongsToExercise
          && isExerciseFinished(activeWorkoutDraft.exercises, exerciseId, updatedWorkoutProgress);
        if (completedWorkout || endsOwnRest || seconds !== undefined) {
          cancelWorkoutTimerNotification(workoutTimer);
          workoutTimer = completedWorkout || seconds === undefined ? null : {
            id: uuidv4(), revision: 0, workoutId, kind: "rest", label: currentExercise.supersetId
              ? "Superset rest" : currentExercise.name,
            exerciseId, supersetId: currentExercise.supersetId,
            endsAtMs: Date.now() + seconds * 1000, pausedSeconds: 0, totalSeconds: seconds,
          };
        }
        set({
          activeWorkoutDraft: { ...activeWorkoutDraft, exercises },
          workoutTimer,
          workoutProgress: updatedWorkoutProgress,
          isWorkoutComplete: completedWorkout,
          currentExerciseIndex: nextExerciseIndex,
          ...(shouldClearDurationSetTimer ? { durationSetTimer: null } : {}),
        });

        return {
          completedSet: true,
          completedExercise,
          completedWorkout,
        };
      },

      removeExerciseFromWorkoutProgress: (exerciseId) => {
        const workoutProgress = get().workoutProgress;
        const activeWorkoutDraft = get().activeWorkoutDraft;

        if (!workoutProgress) return null;
        if (!workoutProgress[exerciseId]) return null;

        const updatedWorkoutProgress: Record<string, { sets: ExerciseSet[]; completed: boolean }> = {};
        let isWorkoutComplete = true;

        Object.keys(workoutProgress).forEach((id) => {
          if (exerciseId !== id) {
            updatedWorkoutProgress[id] = workoutProgress[id];
            if (!updatedWorkoutProgress[id].completed) {
              isWorkoutComplete = false;
            }
          }
        });

        const isLastExerciseInList =
          exerciseId === activeWorkoutDraft?.exercises[activeWorkoutDraft?.exercises.length - 1].id;

        if (isWorkoutComplete) get().stopWorkoutTimer();
        set({
          workoutProgress: updatedWorkoutProgress,
          isWorkoutComplete,
          currentExerciseIndex: isLastExerciseInList
            ? activeWorkoutDraft?.exercises.length - 2
            : get().currentExerciseIndex,
        });
      },

      setCurrentExerciseIndex: (value) => {
        set({
          currentExerciseIndex: value,
        });
      },

      logWorkout: async (duration) => {
        set({
          isLoggingWorkout: true,
        });

        const activeWorkoutDraft = get().activeWorkoutDraft;
        if (!activeWorkoutDraft) {
          set({ isLoggingWorkout: false });
          throw new Error("There is no active workout to complete.");
        }

        const { sessionId, name, notes, exercises, workoutType, crewWorkout } = activeWorkoutDraft;
        // Lock in the finish on the first try, so retrying later never changes the day or duration.
        const finishedAtMs = activeWorkoutDraft.finishedAtMs ?? Date.now();
        const finishedDurationSec = activeWorkoutDraft.finishedDurationSec ?? duration;
        set({ activeWorkoutDraft: { ...activeWorkoutDraft, finishedAtMs, finishedDurationSec } });
        const isStillOpen = () => get().activeWorkoutDraft?.sessionId === sessionId;

        try {
          const request: CompleteWorkoutRequest = {
            sessionId,
            name: name ?? "",
            duration: finishedDurationSec,
            finishedAtMs,
            exercises: exercises.map(normalizeExerciseUnits),
            notes: notes ?? "",
            workoutType,
            // Left out otherwise, because the Firebase client sends undefined as null.
            ...(crewWorkout && { crewWorkout }),
          };

          const response = await createCompleteWorkout(request);
          // The user may have exited the workout while it was saving.
          if (!isStillOpen()) return;

          if (response) {
            // Apple Health is secondary: even local queue failures cannot undo completion.
            try {
              queueCompletedWorkoutForAppleHealth(activeWorkoutDraft, finishedDurationSec, finishedAtMs);
            } catch (error) {
              console.warn("Unable to queue Apple Health export:", error);
            }
            get().stopWorkoutTimer();
            set({
              activeWorkoutDraft: {
                ...activeWorkoutDraft,
                status: "finishing",
              },
              duration: finishedDurationSec,
              completeWorkoutResponse: response,
            });

            return response;
          }

          throw new Error("Your workout could not be saved. Please try again.");
        } catch (error) {
          // Retrying won't help, so unlock the workout for the user to fix or finish again.
          if (isStillOpen() && !isRetryableSaveError(error)) get().reopenFinishedWorkout();
          throw error;
        } finally {
          set({
            isLoggingWorkout: false,
          });
        }
      },

      saveWorkoutAsTemplate: async (template, overwriteTemplateId) => {
        const request: SaveAsTemplateRequest = {
          id: `${uuidv4()}-template`,
          ...(overwriteTemplateId ? { overwriteTemplateId } : {}),
          name: template.name,
          exercises: template.exercises.map(normalizeExerciseUnits).map(withoutDistanceTimes),
          notes: template.notes,
          workoutType: template.workoutType,
        };

        try {
          console.log("Sending save template request: ", request);
          const response = await saveAsTemplate(request);
          if (response) return response;
          return;
        } catch (error) {
          throw error;
        }
      },

      reopenFinishedWorkout: () => {
        const draft = get().activeWorkoutDraft;
        if (!draft) return;
        const { finishedAtMs: _finishedAtMs, finishedDurationSec: _finishedDurationSec, ...reopened } = draft;
        set({ activeWorkoutDraft: reopened });
      },

      clearWorkout: () => {
        get().stopWorkoutTimer();
        set({
          activeWorkoutDraft: null,
          initialWorkout: null,
          workoutProgress: null,
          isWorkoutComplete: false,
          currentExerciseIndex: 0,
          duration: undefined,
          completeWorkoutResponse: undefined,
          durationSetTimer: null,
          activeRun: null,
        });
      },

      setIsWorkoutComplete: (value) => {
        if (value) get().stopWorkoutTimer();
        set({ isWorkoutComplete: value });
      },

      setDurationSetTimer: (value) => {
        set({ durationSetTimer: value });
      },
    }),
    {
      name: "workout-store",
      storage: createJSONStorage(() => mmkvStorage),
      partialize: (state) => ({
        activeWorkoutDraft: state.activeWorkoutDraft,
        workoutProgress: state.workoutProgress,
        isWorkoutComplete: state.isWorkoutComplete,
        currentExerciseIndex: state.currentExerciseIndex,
        duration: state.duration,
        completeWorkoutResponse: state.completeWorkoutResponse,
        durationSetTimer: state.durationSetTimer,
        workoutTimer: state.workoutTimer,
        activeRun: state.activeRun,
      }),
    },
  ),
);
