import { requireOptionalNativeModule } from "expo";
import { Platform } from "react-native";

export type AppleHealthWorkoutAuthorizationStatus = "notDetermined" | "authorized" | "denied" | "unavailable";

export type BuiltModeHealthKitModule = {
  isAvailable(): boolean;
  getWorkoutAuthorizationStatus(): Promise<AppleHealthWorkoutAuthorizationStatus>;
  requestWorkoutAuthorization(): Promise<AppleHealthWorkoutAuthorizationStatus>;
};

export function getBuiltModeHealthKitModule(): BuiltModeHealthKitModule | null {
  if (Platform.OS !== "ios") return null;
  // Older development builds and Expo Go may not contain this native module.
  return requireOptionalNativeModule<BuiltModeHealthKitModule>("BuiltModeHealthKit");
}
