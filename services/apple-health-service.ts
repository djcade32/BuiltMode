import { getBuiltModeHealthConnectModule } from "@/modules/builtmode-health-connect";
import type { AppleHealthWorkoutInput, HealthWorkoutTimes } from "@/modules/builtmode-healthkit";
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

export type WorkoutCalories = {
  calories: number;
  // Where the calories came from, such as "Apple Watch". Null when the device does not say.
  sourceName: string | null;
};

/**
 * Reads the active calories a wearable recorded during a workout.
 * Returns null when there is nothing to show. Calories are never stored or uploaded.
 */
export async function getWorkoutCalories({
  params: { uid, sessionId, savedTimes },
}: {
  // savedTimes is used when this phone has no record of the workout, such as after a reinstall.
  params: { uid: string; sessionId: string; savedTimes?: HealthWorkoutTimes };
}): Promise<WorkoutCalories | null> {
  if (getAuth().currentUser?.uid !== uid || useAppleHealthPreferencesStore.getState().enabledByUid[uid] !== true)
    return null;
  // The export job keeps the exact start and finish times. Saved times leave out pauses, so they are close but not exact.
  const times = useAppleHealthExportStore.getState().jobs[appleHealthExportKey(uid, sessionId)]?.workout ?? savedTimes;
  if (!times) return null;

  try {
    const healthModule = getHealthModule();
    // Older app builds do not have getActiveCalories.
    if (!healthModule?.isAvailable() || typeof healthModule.getActiveCalories !== "function") return null;
    // Prefer the calories from the watch or app that logged this same workout.
    const others = (await healthModule.getOtherAppWorkouts?.(times.startedAtMs, times.completedAtMs)) ?? [];
    const preferredSource = others.find((other) => isSameWorkout(times, other))?.source ?? null;
    const result = await healthModule.getActiveCalories(times.startedAtMs, times.completedAtMs, preferredSource);

    const calories = Math.round(result?.calories ?? 0);
    return calories ? { calories, sourceName: result?.sourceName ?? null } : null;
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

/**
 * True when both workouts spend at least half of their time overlapping.
 * Checking both keeps a short warm-up run, or a watch left running for hours, from counting as a match.
 */
export function isSameWorkout(a: HealthWorkoutTimes, b: HealthWorkoutTimes): boolean {
  const overlapMs = Math.min(a.completedAtMs, b.completedAtMs) - Math.max(a.startedAtMs, b.startedAtMs);
  const longerMs = Math.max(a.completedAtMs - a.startedAtMs, b.completedAtMs - b.startedAtMs);
  return overlapMs > 0 && overlapMs >= longerMs / 2;
}

/** Checks whether a watch or another app already logged this workout. If the check fails, BuiltMode saves as usual. */
async function wasLoggedByAnotherApp(
  healthModule: BuiltModeHealthKitModule,
  workout: AppleHealthWorkoutInput,
): Promise<boolean> {
  // Older app builds do not have getOtherAppWorkouts.
  if (typeof healthModule.getOtherAppWorkouts !== "function") return false;
  try {
    const others = await healthModule.getOtherAppWorkouts(workout.startedAtMs, workout.completedAtMs);
    return others.some((other) => isSameWorkout(workout, other));
  } catch (error) {
    console.warn("Unable to check for duplicate workouts:", error);
    return false;
  }
}

const getSkippedMessage = () => `Already in ${getHealthAppName()} from your watch or another app.`;

const LATE_DUPLICATE_WINDOW_MS = 48 * 60 * 60 * 1000;

/**
 * Watches often save after BuiltMode does: an Apple Watch workout is saved once it is stopped,
 * and Garmin syncs later. This removes BuiltMode's copy when a matching workout has since appeared.
 */
export async function removeLateDuplicateWorkouts(uid: string): Promise<void> {
  const recentlySaved = Object.entries(useAppleHealthExportStore.getState().jobs).filter(
    ([, job]) =>
      job.uid === uid &&
      job.status === "saved" &&
      Date.now() - job.workout.completedAtMs < LATE_DUPLICATE_WINDOW_MS,
  );
  if (!recentlySaved.length) return;
  const healthModule = getHealthModule();
  if (!healthModule?.isAvailable()) return;

  for (const [key, job] of recentlySaved) {
    if (!(await wasLoggedByAnotherApp(healthModule, job.workout))) continue;
    // The account or preference may have changed while waiting.
    if (
      getAuth().currentUser?.uid !== uid ||
      useAppleHealthPreferencesStore.getState().enabledByUid[uid] !== true
    )
      return;
    try {
      await healthModule.deleteWorkout(job.workout.syncIdentifier);
      useAppleHealthExportStore.getState().update(key, { status: "skipped", message: getSkippedMessage() });
    } catch (error) {
      // The job stays "saved", so the next time the app opens tries again.
      console.warn("Unable to remove duplicate workout:", error);
    }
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
      const alreadyLogged = await wasLoggedByAnotherApp(healthKit, job.workout);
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
      if (alreadyLogged) {
        // A save interrupted by the app closing may have already written BuiltMode's copy.
        await healthKit
          .deleteWorkout(job.workout.syncIdentifier)
          .catch((error) => console.warn("Unable to remove duplicate workout:", error));
        update("skipped", getSkippedMessage());
        continue;
      }
      await healthKit.saveWorkout(job.workout);
      update("saved");
    } catch {
      update("failed", `Couldn’t save to ${getHealthAppName()}. Your BuiltMode workout is saved.`);
    }
  }
}
