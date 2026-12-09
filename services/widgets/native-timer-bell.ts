/*
 * On Android, the workout card's native countdown (WorkoutTimerService) rings the
 * bell, so the app must not ring it too. iOS never sets this.
 */
let nativeTimerId: string | null = null;

/** Records which timer the workout card is counting down, or null for none. */
export function setNativeTimerBell(timerId: string | null): void {
  nativeTimerId = timerId;
}

/** True when the workout card will ring this timer's bell itself. */
export function ringsTimerBellNatively(timerId: string): boolean {
  return nativeTimerId === timerId;
}
