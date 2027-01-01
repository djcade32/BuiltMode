import type { HomeWidgetEntry } from "@/lib/utils/widgetState";
import { getHomeWidgetsModule } from "@/modules/builtmode-home-widgets";

/** Gives the Android widgets their schedule. The native module shows each entry when its time comes. */
export function setWidgetTimeline(entries: HomeWidgetEntry[]): void {
  const timeline = entries.map(({ date, props }) => ({ startsAtMs: date.getTime(), state: props }));
  getHomeWidgetsModule()?.setTimeline(JSON.stringify(timeline));
}
