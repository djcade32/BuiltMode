import { isGpsRun } from "@/lib/utils/runTracker";
import type { Exercise } from "@/packages/shared/src";
import { useWorkoutStore } from "@/stores/workout-store";
import * as Location from "expo-location";
import * as TaskManager from "expo-task-manager";
import { AppState } from "react-native";

const RUN_LOCATION_TASK = "builtmode-run-location";

let queue: Promise<void> = Promise.resolve();

// Must be defined when the app starts, so points can arrive while the phone is locked. See index.js.
TaskManager.defineTask<{ locations: Location.LocationObject[] }>(RUN_LOCATION_TASK, async ({ data, error }) => {
  if (error) {
    console.warn("Unable to read the run's location:", error.message);
    return;
  }
  useWorkoutStore.getState().addRunPoints(
    data.locations.map(({ coords, timestamp }) => ({
      latitude: coords.latitude,
      longitude: coords.longitude,
      timestampMs: timestamp,
      accuracyMeters: coords.accuracy,
    })),
  );
});

/** False until the phone has asked the user for location, so the app can explain why first. */
export async function hasAskedForLocation(): Promise<boolean> {
  try {
    return (await Location.getForegroundPermissionsAsync()).status !== "undetermined";
  } catch (error) {
    console.warn("Unable to check location access:", error);
    return true;
  }
}

/** Asks the first time. False when location is off, denied, or only approximate, which can't measure a run. */
export async function requestRunLocation(): Promise<boolean> {
  try {
    const permission = await Location.requestForegroundPermissionsAsync();
    const isApproximate = permission.ios?.accuracy === "reduced" || permission.android?.accuracy === "coarse";
    return permission.granted && !isApproximate && (await Location.hasServicesEnabledAsync());
  } catch (error) {
    console.warn("Unable to check location access:", error);
    return false;
  }
}

/** Starts or continues a run. Without location, the run is still timed. */
export async function startRun(exercise: Exercise, setId: string): Promise<void> {
  const usesGps = isGpsRun(exercise) && (await requestRunLocation());
  useWorkoutStore.getState().startRun({ exerciseId: exercise.id, setId, usesGps });
}

/**
 * Turns GPS on or off to match the active run. It stays on during a pause, because
 * iPhone won't let it restart when the user resumes from the Lock Screen.
 */
function syncRunLocation(): Promise<void> {
  queue = queue
    .then(async () => {
      const shouldTrack = useWorkoutStore.getState().activeRun?.usesGps ?? false;
      const isTracking = await Location.hasStartedLocationUpdatesAsync(RUN_LOCATION_TASK);
      if (shouldTrack === isTracking) return;
      if (!shouldTrack) {
        await Location.stopLocationUpdatesAsync(RUN_LOCATION_TASK);
        return;
      }
      await Location.startLocationUpdatesAsync(RUN_LOCATION_TASK, {
        accuracy: Location.Accuracy.Highest,
        distanceInterval: 5,
        timeInterval: 2000,
        activityType: Location.ActivityType.Fitness,
        // iPhone would otherwise stop at a long red light and not start again.
        pausesUpdatesAutomatically: false,
        showsBackgroundLocationIndicator: true,
        foregroundService: {
          notificationTitle: "Tracking your run",
          notificationBody: "BuiltMode is measuring your distance.",
          notificationColor: "#C6A34A",
        },
      });
    })
    .catch((error) => console.warn("Unable to update run tracking:", error));
  return queue;
}

useWorkoutStore.subscribe((current, previous) => {
  if (current.activeRun?.usesGps !== previous.activeRun?.usesGps) void syncRunLocation();
});

// Android only allows GPS to start while the app is open, so try again whenever it opens.
AppState.addEventListener("change", (state) => {
  if (state === "active") void syncRunLocation();
});

// Picks up a run that was going when the app last closed.
void syncRunLocation();
