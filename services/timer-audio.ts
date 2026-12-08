import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from "expo-audio";
import { AppState, Platform } from "react-native";
import { useWorkoutStore } from "@/stores/workout-store";

const BELL_SOUND = require("@/assets/sounds/double_bell.mp3");
// Looped while a timer runs. Playing audio keeps iOS from suspending the app in the
// background, so the bell can still play on time when the phone is locked.
const SILENT_LOOP = require("@/assets/sounds/silence.wav");
// How long the loop outlives the latest deadline, so the bell has time to start.
const KEEP_ALIVE_GRACE_MS = 3000;

type TimerState = Pick<ReturnType<typeof useWorkoutStore.getState>, "workoutTimer" | "durationSetTimer">;

let bellPlayer: AudioPlayer | null = null;
let keepAlivePlayer: AudioPlayer | null = null;
let isKeepAliveOn = false;

/** Lets timer sounds play on Silent Mode and in the background, mixed over the user's music. */
export async function configureTimerAudio(): Promise<void> {
  try {
    await setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: true, interruptionMode: "mixWithOthers" });
  } catch (error) {
    console.warn("Unable to configure timer audio", error);
  }
}

export function playTimerBell(): void {
  // In the background Android rings from the timer notification instead, so don't ring twice.
  if (Platform.OS === "android" && AppState.currentState !== "active") return;
  try {
    const player = (bellPlayer ??= createAudioPlayer(BELL_SOUND));
    void player.seekTo(0).then(() => player.play()).catch((error) => console.warn("Unable to play timer bell", error));
  } catch (error) {
    console.warn("Unable to play timer bell", error);
  }
}

/** The latest future deadline among running timers, or null when none is counting down. */
export function getLatestTimerDeadline(state: TimerState, nowMs = Date.now()): number | null {
  const durationDeadline = state.durationSetTimer?.status === "running" ? state.durationSetTimer.expiresAtMs : null;
  const deadlines = [state.workoutTimer?.endsAtMs, durationDeadline]
    .filter((ms): ms is number => typeof ms === "number" && ms > nowMs);
  return deadlines.length > 0 ? Math.max(...deadlines) : null;
}

/**
 * iOS only: keeps the silent loop playing exactly while a timer counts down.
 * Android doesn't need it because its alarm notification rings without the app. Returns an unsubscribe function.
 */
export function watchTimerAudio(): () => void {
  if (Platform.OS !== "ios") return () => {};
  let stopTimeout: ReturnType<typeof setTimeout> | undefined;
  const sync = () => {
    clearTimeout(stopTimeout);
    const deadline = getLatestTimerDeadline(useWorkoutStore.getState());
    setKeepAlive(deadline !== null);
    // Re-check after the deadline in case no screen clears the finished timer.
    if (deadline !== null) stopTimeout = setTimeout(sync, deadline - Date.now() + KEEP_ALIVE_GRACE_MS);
  };
  sync();
  const unsubscribe = useWorkoutStore.subscribe(sync);
  return () => {
    clearTimeout(stopTimeout);
    unsubscribe();
    setKeepAlive(false);
  };
}

function setKeepAlive(on: boolean) {
  if (on === isKeepAliveOn) return;
  try {
    if (on) {
      keepAlivePlayer ??= createAudioPlayer(SILENT_LOOP);
      keepAlivePlayer.loop = true;
      keepAlivePlayer.play();
    } else {
      keepAlivePlayer?.pause();
    }
    isKeepAliveOn = on;
  } catch (error) {
    console.warn("Unable to update timer keep-alive audio", error);
  }
}
