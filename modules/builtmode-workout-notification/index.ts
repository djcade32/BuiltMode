import { requireOptionalNativeModule } from "expo";
import { Platform } from "react-native";

export type WorkoutNotification = {
  workoutId: string;
  uid: string;
  title: string;
  text: string;
  timerStartedAtMs: number;
  isPaused: boolean;
  exerciseId: string | null;
  setId: string | null;
  actionLabel: string;
};

type WorkoutNotificationModule = {
  show(notification: WorkoutNotification): Promise<boolean>;
  dismiss(): Promise<void>;
};

export function getWorkoutNotificationModule(): WorkoutNotificationModule | null {
  return Platform.OS === "android"
    ? requireOptionalNativeModule<WorkoutNotificationModule>("BuiltModeWorkoutNotification")
    : null;
}
