import { getAnalytics, logEvent, logScreenView, setAnalyticsCollectionEnabled } from "@react-native-firebase/analytics";
import { getCrashlytics, recordError } from "@react-native-firebase/crashlytics";

// Anonymous product analytics and crash reports. We never set a user ID, so
// nothing sent from here is linked to a BuiltMode account.

/** Turns analytics off in development builds so testing does not count as real usage. */
export function initAnalytics() {
  void setAnalyticsCollectionEnabled(getAnalytics(), !__DEV__).catch(() => {});
}

/**
 * Records a screen view. `screenName` should be the route pattern
 * (like "(protected)/invite/[uid]"), never a path with real IDs in it.
 */
export function trackScreen(screenName: string) {
  if (__DEV__) return;
  void logScreenView(getAnalytics(), { screen_name: screenName, screen_class: screenName }).catch(() => {});
}

/** Records a custom event, like "workout_save_failed". */
export function trackEvent(name: string, params?: Record<string, string | number>) {
  if (__DEV__) return;
  void logEvent(getAnalytics(), name, params).catch(() => {});
}

/** Sends a handled error to Crashlytics so we can see failures users hit without crashing. */
export function reportError(error: unknown, context: string) {
  if (__DEV__) return;
  const reported = error instanceof Error ? error : new Error(String(error));
  recordError(getCrashlytics(), reported, context);
}
