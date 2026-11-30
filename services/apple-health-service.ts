import type { AppleHealthWorkoutInput } from "@/modules/builtmode-healthkit";
import { AppleHealthWorkoutAuthorizationStatus, getBuiltModeHealthKitModule } from "@/modules/builtmode-healthkit";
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

export async function getAppleHealthWorkoutAuthorizationStatus(): Promise<AppleHealthWorkoutAuthorizationStatus> {
  const healthKit = getBuiltModeHealthKitModule();
  if (!healthKit?.isAvailable()) return "unavailable";
  return healthKit.getWorkoutAuthorizationStatus();
}

let authorizationRequest: Promise<AppleHealthWorkoutAuthorizationStatus> | null = null;

// Call only after the user explicitly chooses to connect Apple Health.
export async function requestAppleHealthWorkoutAuthorization(): Promise<AppleHealthWorkoutAuthorizationStatus> {
  const healthKit = getBuiltModeHealthKitModule();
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
    Platform.OS !== "ios" ||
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
        update("blocked", "Apple Health is off for this account.");
        continue;
      }
      update("saving");
      const healthKit = getBuiltModeHealthKitModule();
      if (!healthKit?.isAvailable() || typeof healthKit.saveWorkout !== "function") {
        update("blocked", "Apple Health export is unavailable in this app build.");
        continue;
      }
      const permission = await healthKit.getWorkoutAuthorizationStatus();
      // Recheck after awaiting native work: the account or preference may have changed.
      if (
        getAuth().currentUser?.uid !== uid ||
        useAppleHealthPreferencesStore.getState().enabledByUid[uid] !== true
      ) {
        update("blocked", "Apple Health export is paused.");
        return;
      }
      if (permission !== "authorized") {
        update("blocked", "Allow workout access in Apple Health to export this workout.");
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
      update("failed", "Couldn’t save to Apple Health. Your BuiltMode workout is saved.");
    }
  }
}
