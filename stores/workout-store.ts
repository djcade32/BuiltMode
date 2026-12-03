import { isAppUpdateRequired } from "./app-version-store";
import { queueCompletedWorkoutForAppleHealth } from "@/services/apple-health-service";
import { normalizeExerciseUnits } from "@/packages/shared/src/utils/exerciseUnits";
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
import type { ActiveWorkoutDraft } from "@builtmode/shared/types/workout";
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

const EMPTY_COMPLETE_CURRENT_SET_RESULT: CompleteCurrentSetResult = {
  completedSet: false,
  completedExercise: false,
  completedWorkout: false,
};

export interface WorkoutState {
  duration?: number;
  isLoggingWorkout: boolean;
  initialWorkout: {
    name: string;
    exercises: Exercise[];
    workoutType: WorkoutType;
    notes?: string;
  } | null;
  activeWorkoutDraft: ActiveWorkoutDraft | null;
  workoutProgress: Record<string, { sets: ExerciseSet[]; completed: boolean }> | null;
  isWorkoutComplete: boolean;
  currentExerciseIndex: number;
  durationSetTimer: PersistedDurationSetTimer | null;
  completeWorkoutResponse?: CompleteWorkoutResponse;
  startWorkout: (payload: {
    name: string;
    sessionId: string;
    uid: string;
    exercises: Exercise[];
    workoutType: WorkoutType;
    notes?: string;
  }) => void;
  updateWorkout: (payload: { sessionId: string; uid: string; exercises: Exercise[]; notes?: string }) => void;
  updateWorkoutProgress: (payload: { exerciseId: string; sets: ExerciseSet[]; completed?: boolean }) => void;
  completeCurrentSet: (payload: CompleteCurrentSetPayload) => CompleteCurrentSetResult;
  removeExerciseFromWorkoutProgress: (exerciseId: string) => void;
  setInitialWorkout: (
    payload: {
      name: string;
      exercises: Exercise[];
      workoutType: WorkoutType;
      notes?: string;
    } | null,
  ) => void;
  setCurrentExerciseIndex: (value: number) => void;
  logWorkout: (duration: number) => Promise<CompleteWorkoutResponse | undefined>;
  clearWorkout: () => void;
  saveWorkoutAsTemplate: (template: any, overwriteTemplateId?: string) => Promise<SaveAsTemplateResponse | undefined>;
  setIsWorkoutComplete: (value: boolean) => void;
  setDurationSetTimer: (timer: PersistedDurationSetTimer | null) => void;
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

      startWorkout: ({ name, sessionId, uid, exercises, workoutType, notes }) => {
        // Existing drafts may finish; no new session may start under a required policy.
        if (isAppUpdateRequired()) return;
        const activeWorkout: ActiveWorkoutDraft = {
          name,
          sessionId,
          uid,
          exercises: exercises.map(normalizeExerciseUnits),
          startedAtMs: Date.now(),
          status: "active",
          lastEditedAtMs: Date.now(),
          workoutType,
          notes,
        };

        set({
          activeWorkoutDraft: activeWorkout,
        });
      },

      updateWorkout: ({ sessionId, uid, exercises, notes }) => {
        set({
          activeWorkoutDraft: {
            ...get().activeWorkoutDraft,
            sessionId,
            uid,
            exercises: exercises.map(normalizeExerciseUnits),
            startedAtMs: get().activeWorkoutDraft?.startedAtMs ?? Date.now(),
            status: "active",
            lastEditedAtMs: Date.now(),
            notes: notes ?? undefined,
          },
        });
      },

      setInitialWorkout: (
        payload: { name: string; exercises: Exercise[]; workoutType: WorkoutType; notes?: string } | null,
      ) =>
        set({
          initialWorkout: payload
            ? {
                name: payload.name,
                workoutType: payload.workoutType,
                exercises: payload.exercises.map(normalizeExerciseUnits),
                notes: payload.notes,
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

        set({
          workoutProgress: updatedWorkoutProgress,
          isWorkoutComplete,
        });
      },

      completeCurrentSet: ({ workoutId, exerciseId, setId }) => {
        const { activeWorkoutDraft, currentExerciseIndex, workoutProgress, durationSetTimer } = get();

        if (!activeWorkoutDraft || activeWorkoutDraft.sessionId !== workoutId) {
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
        const completedSetIds = new Set(completedSets.map((completedSet) => completedSet.id));
        const currentSet = currentExercise.sets.find((exerciseSet) => !completedSetIds.has(exerciseSet.id));

        if (!currentSet || currentSet.id !== setId) {
          return EMPTY_COMPLETE_CURRENT_SET_RESULT;
        }

        const updatedSets = [...completedSets, currentSet];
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

        let nextExerciseIndex = currentExerciseIndex;

        if (completedExercise && !completedWorkout) {
          for (let offset = 1; offset <= activeWorkoutDraft.exercises.length; offset += 1) {
            const candidateIndex = (currentExerciseIndex + offset) % activeWorkoutDraft.exercises.length;
            const candidateExercise = activeWorkoutDraft.exercises[candidateIndex];

            if (updatedWorkoutProgress[candidateExercise.id]?.completed !== true) {
              nextExerciseIndex = candidateIndex;
              break;
            }
          }
        }

        const shouldClearDurationSetTimer =
          durationSetTimer?.exerciseId === exerciseId && durationSetTimer.setId === setId;

        if (shouldClearDurationSetTimer && durationSetTimer?.notificationId) {
          void cancelDurationTimerNotification(durationSetTimer.notificationId).catch((error) => {
            console.error("Failed to cancel duration timer notification:", error);
          });
        }

        set({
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

        const { sessionId, name, notes, exercises, workoutType } = activeWorkoutDraft;
        const completedAtMs = Date.now();

        try {
          const request: CompleteWorkoutRequest = {
            sessionId,
            name: name ?? "",
            duration,
            exercises: exercises.map(normalizeExerciseUnits),
            notes: notes ?? "",
            workoutType,
          };

          const response = await createCompleteWorkout(request);

          if (response) {
            // Apple Health is secondary: even local queue failures cannot undo completion.
            try {
              queueCompletedWorkoutForAppleHealth(activeWorkoutDraft, duration, completedAtMs);
            } catch (error) {
              console.warn("Unable to queue Apple Health export:", error);
            }
            set({
              activeWorkoutDraft: {
                ...activeWorkoutDraft,
                status: "finishing",
              },
              duration,
              completeWorkoutResponse: response,
            });

            return response;
          }

          return;
        } catch (error) {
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
          exercises: template.exercises.map(normalizeExerciseUnits),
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

      clearWorkout: () =>
        set({
          activeWorkoutDraft: null,
          initialWorkout: null,
          workoutProgress: null,
          isWorkoutComplete: false,
          currentExerciseIndex: 0,
          duration: undefined,
          completeWorkoutResponse: undefined,
          durationSetTimer: null,
        }),

      setIsWorkoutComplete: (value) =>
        set({
          isWorkoutComplete: value,
        }),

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
      }),
    },
  ),
);
