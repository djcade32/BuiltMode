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

export type BuiltModeHealthKitModule = {
  saveWorkout(workout: AppleHealthWorkoutInput): Promise<void>;
  // Null means no wearable calories were found or read access was not granted.
  getActiveCalories(startedAtMs: number, completedAtMs: number): Promise<number | null>;
  isAvailable(): boolean;
  getWorkoutAuthorizationStatus(): Promise<AppleHealthWorkoutAuthorizationStatus>;
  requestWorkoutAuthorization(): Promise<AppleHealthWorkoutAuthorizationStatus>;
};

export function getBuiltModeHealthKitModule(): BuiltModeHealthKitModule | null {
  if (Platform.OS !== "ios") return null;
  // Older development builds and Expo Go may not contain this native module.
  return requireOptionalNativeModule<BuiltModeHealthKitModule>("BuiltModeHealthKit");
}
