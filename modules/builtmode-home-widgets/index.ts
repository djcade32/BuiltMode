import { requireOptionalNativeModule } from "expo";

type HomeWidgetsModule = {
  /** Saves the schedule as JSON and redraws the widgets. See HomeWidgetStore.kt for the format. */
  setTimeline(timelineJson: string): void;
};

/** Null in builds made before the Android widgets were added. */
export function getHomeWidgetsModule(): HomeWidgetsModule | null {
  return requireOptionalNativeModule<HomeWidgetsModule>("BuiltModeHomeWidgets");
}
