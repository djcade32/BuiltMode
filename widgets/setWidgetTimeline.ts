import type { HomeWidgetEntry } from "@/lib/utils/widgetState";
import WeeklyTargetWidget from "@/widgets/WeeklyTargetWidget";
import WorkoutCalendarWidget from "@/widgets/WorkoutCalendarWidget";

/** Gives the iPhone widgets their schedule. iOS shows each entry when its time comes. */
export function setWidgetTimeline(entries: HomeWidgetEntry[]): void {
  WeeklyTargetWidget.updateTimeline(entries);
  WorkoutCalendarWidget.updateTimeline(entries);
}
