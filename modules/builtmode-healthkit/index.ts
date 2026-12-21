import { requireOptionalNativeModule } from "expo";
import { Platform } from "react-native";

export type AppleHealthWorkoutAuthorizationStatus = "notDetermined" | "authorized" | "denied" | "unavailable";

export type AppleHealthWorkoutInput = {
  syncIdentifier: string;
  activityType: "traditionalStrengthTraining" | "mixedCardio" | "crossTraining" | "other";
  startedAtMs: number;
  completedAtMs: number;
  durationSeconds: number;
};

export type HealthWorkoutTimes = Pick<AppleHealthWorkoutInput, "startedAtMs" | "completedAtMs">;

// source is the app's ID, such as com.garmin.connect.mobile.
export type OtherAppWorkout = HealthWorkoutTimes & { source: string };

export type HealthCalories = {
  calories: number;
  source: string;
  // A name to show, such as "Apple Watch". Null when the device does not say.
  sourceName: string | null;
};

export type BuiltModeHealthKitModule = {
  saveWorkout(workout: AppleHealthWorkoutInput): Promise<void>;
  // Null means no wearable calories were found or read access was not granted.
  // preferredSource picks that app's calories when it recorded any, such as the watch that logged the workout.
  getActiveCalories(
    startedAtMs: number,
    completedAtMs: number,
    preferredSource?: string | null,
  ): Promise<HealthCalories | null>;
  // Workouts other apps saved that touch this time range. Empty when read access was not granted.
  getOtherAppWorkouts(startedAtMs: number, completedAtMs: number): Promise<OtherAppWorkout[]>;
  // Deletes the copy BuiltMode saved. Health apps never let BuiltMode delete another app's data.
  deleteWorkout(syncIdentifier: string): Promise<void>;
  isAvailable(): boolean;
  getWorkoutAuthorizationStatus(): Promise<AppleHealthWorkoutAuthorizationStatus>;
  requestWorkoutAuthorization(): Promise<AppleHealthWorkoutAuthorizationStatus>;
};

export function getBuiltModeHealthKitModule(): BuiltModeHealthKitModule | null {
  if (Platform.OS !== "ios") return null;
  // Older development builds and Expo Go may not contain this native module.
  return requireOptionalNativeModule<BuiltModeHealthKitModule>("BuiltModeHealthKit");
}
