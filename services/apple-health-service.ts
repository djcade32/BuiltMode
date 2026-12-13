import { getBuiltModeHealthConnectModule } from "@/modules/builtmode-health-connect";
import type { AppleHealthWorkoutInput } from "@/modules/builtmode-healthkit";
import {
  AppleHealthWorkoutAuthorizationStatus,
  BuiltModeHealthKitModule,
  getBuiltModeHealthKitModule,
} from "@/modules/builtmode-healthkit";
import { getHealthAppName, isHealthExportPlatform } from "@/services/health-platform";
import {
  AppleHealthExportJob,
  appleHealthExportKey,
  useAppleHealthExportStore,
} from "@/stores/apple-health-export-store";
import { useAppleHealthPreferencesStore } from "@/stores/apple-health-preferences-store";
import type { ActiveWorkoutDraft } from "@builtmode/shared/types/workout";
import { getAuth } from "firebase/auth";
import { Platform } from "react-native";

export type { AppleHealthWorkoutAuthorizationStatus } from "@/modules/builtmode-healthkit";

// Both native modules share one interface, so the rest of this file works on either platform.
function getHealthModule(): BuiltModeHealthKitModule | null {
  return Platform.OS === "android" ? getBuiltModeHealthConnectModule() : getBuiltModeHealthKitModule();
}

export async function getAppleHealthWorkoutAuthorizationStatus(): Promise<AppleHealthWorkoutAuthorizationStatus> {
  const healthKit = getHealthModule();
  if (!healthKit?.isAvailable()) return "unavailable";
  return healthKit.getWorkoutAuthorizationStatus();
}

let authorizationRequest: Promise<AppleHealthWorkoutAuthorizationStatus> | null = null;

// Call only after the user explicitly chooses to connect the health app.
export async function requestAppleHealthWorkoutAuthorization(): Promise<AppleHealthWorkoutAuthorizationStatus> {
  const healthKit = getHealthModule();
  if (!healthKit?.isAvailable()) return "unavailable";
  if (authorizationRequest) return authorizationRequest;

  authorizationRequest = healthKit.requestWorkoutAuthorization();
  try {
    return await authorizationRequest;
  } finally {
    authorizationRequest = null;
  }
}

// Export jobs contain only a workout summary, never photos, sets, notes, or health readings.
export function mapAppleHealthActivityType(type?: string): AppleHealthWorkoutInput["activityType"] {
  switch (type) {
    case "strength":
      return "traditionalStrengthTraining";
    case "cardio":
      return "mixedCardio";
    case "conditioning":
    case "mixed":
      return "crossTraining";
    default:
      return "other";
  }
}

export function queueCompletedWorkoutForAppleHealth(
  draft: ActiveWorkoutDraft,
  durationSeconds: number,
  completedAtMs: number,
): void {
  if (
    !isHealthExportPlatform() ||
    getAuth().currentUser?.uid !== draft.uid ||
    useAppleHealthPreferencesStore.getState().enabledByUid[draft.uid] !== true
  )
    return;
  useAppleHealthExportStore.getState().enqueue({
    uid: draft.uid,
    sessionId: draft.sessionId,
    workout: {
      syncIdentifier: `builtmode:${draft.sessionId}`,
      activityType: mapAppleHealthActivityType(draft.workoutType),
      startedAtMs: draft.startedAtMs,
      completedAtMs,
      durationSeconds,
    },
  });
}

/**
 * Reads the active calories a wearable recorded during a workout logged on this device.
 * Returns null when there is nothing to show. Calories are never stored or uploaded.
 */
export async function getWorkoutCalories({
  params: { uid, sessionId },
}: {
  params: { uid: string; sessionId: string };
}): Promise<number | null> {
  if (getAuth().currentUser?.uid !== uid || useAppleHealthPreferencesStore.getState().enabledByUid[uid] !== true)
    return null;
  // The export job is the only place that keeps the workout's exact start and finish times.
  const workout = useAppleHealthExportStore.getState().jobs[appleHealthExportKey(uid, sessionId)]?.workout;
  if (!workout) return null;

  try {
    const healthModule = getHealthModule();
    // Older app builds do not have getActiveCalories.
    if (!healthModule?.isAvailable() || typeof healthModule.getActiveCalories !== "function") return null;
    const calories = await healthModule.getActiveCalories(workout.startedAtMs, workout.completedAtMs);

    return Math.round(calories ?? 0) || null;
  } catch (error) {
    console.warn("Unable to read workout calories:", error);
    return null;
  }
}

export function retryAppleHealthExport(uid: string, sessionId: string): void {
  if (getAuth().currentUser?.uid !== uid) return;
  const key = appleHealthExportKey(uid, sessionId);
  const job = useAppleHealthExportStore.getState().jobs[key];
  if (job && (job.status === "failed" || job.status === "blocked")) {
    useAppleHealthExportStore.getState().update(key, { status: "pending", message: undefined });
  }
}

export function retryPendingAppleHealthExports(uid: string): void {
  for (const job of Object.values(useAppleHealthExportStore.getState().jobs)) {
    if (job.uid === uid) retryAppleHealthExport(uid, job.sessionId);
  }
}

const exportRuns = new Map<string, Promise<void>>();
export function processAppleHealthExports(uid: string): Promise<void> {
  const running = exportRuns.get(uid);
  if (running) return running;
  const task = processPendingExports(uid).finally(() => exportRuns.delete(uid));
  exportRuns.set(uid, task);
  return task;
}

async function processPendingExports(uid: string): Promise<void> {
  while (getAuth().currentUser?.uid === uid) {
    const entry = Object.entries(useAppleHealthExportStore.getState().jobs).find(
      ([, job]) => job.uid === uid && job.status === "pending",
    );
    if (!entry) return;
    const [key, job] = entry;
    const update = (status: AppleHealthExportJob["status"], message?: string) =>
      useAppleHealthExportStore.getState().update(key, { status, message });
    try {
      if (useAppleHealthPreferencesStore.getState().enabledByUid[uid] !== true) {
        update("blocked", `${getHealthAppName()} is off for this account.`);
        continue;
      }
      update("saving");
      const healthKit = getHealthModule();
      if (!healthKit?.isAvailable() || typeof healthKit.saveWorkout !== "function") {
        update("blocked", `${getHealthAppName()} export is unavailable on this device or app build.`);
        continue;
      }
      const permission = await healthKit.getWorkoutAuthorizationStatus();
      // Recheck after awaiting native work: the account or preference may have changed.
      if (
        getAuth().currentUser?.uid !== uid ||
        useAppleHealthPreferencesStore.getState().enabledByUid[uid] !== true
      ) {
        update("blocked", `${getHealthAppName()} export is paused.`);
        return;
      }
      if (permission !== "authorized") {
        update("blocked", `Allow workout access in ${getHealthAppName()} to export this workout.`);
        continue;
      }
      const { startedAtMs, completedAtMs, durationSeconds } = job.workout;
      if (
        ![startedAtMs, completedAtMs, durationSeconds].every(Number.isFinite) ||
        startedAtMs <= 0 ||
        completedAtMs <= startedAtMs ||
        durationSeconds <= 0 ||
        durationSeconds > (completedAtMs - startedAtMs) / 1000 + 1
      ) {
        update("failed", "The workout dates or duration could not be exported.");
        continue;
      }
      await healthKit.saveWorkout(job.workout);
      update("saved");
    } catch {
      update("failed", `Couldn’t save to ${getHealthAppName()}. Your BuiltMode workout is saved.`);
    }
  }
}
