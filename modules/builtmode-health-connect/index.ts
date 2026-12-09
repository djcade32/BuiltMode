import { requireOptionalNativeModule } from "expo";
import { Platform } from "react-native";
import type { BuiltModeHealthKitModule } from "@/modules/builtmode-healthkit";

// Same interface as the HealthKit module, so the export queue can use either one.
export type BuiltModeHealthConnectModule = BuiltModeHealthKitModule;

export function getBuiltModeHealthConnectModule(): BuiltModeHealthConnectModule | null {
  if (Platform.OS !== "android") return null;
  // Older development builds may not contain this native module.
  return requireOptionalNativeModule<BuiltModeHealthConnectModule>("BuiltModeHealthConnect");
}
