import { Platform } from "react-native";

// Workouts export to Apple Health on iOS and to Health Connect on Android.
export function isHealthExportPlatform(): boolean {
  return Platform.OS === "ios" || Platform.OS === "android";
}

export function getHealthAppName(): string {
  return Platform.OS === "android" ? "Health Connect" : "Apple Health";
}
