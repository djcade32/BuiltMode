import {
  AppleHealthWorkoutAuthorizationStatus,
  getBuiltModeHealthKitModule,
} from "@/modules/builtmode-healthkit";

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
