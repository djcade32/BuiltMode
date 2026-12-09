import { requireOptionalNativeModule } from "expo";
import { Platform } from "react-native";

/** Rest view data. endsAtMs is null while the timer is paused. */
export type WorkoutNotificationTimer = {
  timerId: string;
  endsAtMs: number | null;
  pausedSeconds: number;
  /** The timer's full length, for the progress bar. Null when unknown. */
  totalSeconds: number | null;
  title: string;
  text: string;
};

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
  /** When set, the card shows the rest view until the timer ends. */
  timer: WorkoutNotificationTimer | null;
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
