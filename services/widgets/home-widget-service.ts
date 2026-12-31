import dayjs from "@/lib/dayjs";
import { buildHomeWidgetTimeline, EMPTY_WIDGET_STATE, type HomeWidgetEntry } from "@/lib/utils/widgetState";
import { getWorkoutActivityRange } from "@/lib/utils/workoutActivity";
import { fetchUserMonthAggregate, fetchUserStats, fetchUserWeekAggregate } from "@/services/user-service";
import { useUserStore } from "@/stores/user-store";
import WeeklyTargetWidget from "@/widgets/WeeklyTargetWidget";
import WorkoutCalendarWidget from "@/widgets/WorkoutCalendarWidget";
import { getWeekId } from "@builtmode/shared";
import { Platform } from "react-native";

// Raised by every refresh and clear, so a slow refresh can't replace newer data.
let latestUpdate = 0;

const setTimeline = (entries: HomeWidgetEntry[]) => {
  WeeklyTargetWidget.updateTimeline(entries);
  WorkoutCalendarWidget.updateTimeline(entries);
};

/** Loads the signed-in user's latest progress and shows it in the Home Screen widgets. */
export const refreshHomeWidgets = async (): Promise<void> => {
  if (Platform.OS !== "ios") return;
  const { user } = useUserStore.getState();
  if (!user?.homeTimezone || !user.weeklyTargetDays) return;

  const update = ++latestUpdate;
  const { uid, homeTimezone } = user;
  const now = new Date();
  const today = dayjs(now).tz(homeTimezone).format("YYYY-MM-DD");

  try {
    const [week, stats, ...months] = await Promise.all([
      fetchUserWeekAggregate({ params: { uid, weekId: getWeekId(now, homeTimezone) } }),
      fetchUserStats({ params: { uid } }),
      ...getWorkoutActivityRange(today).monthIds.map((monthId) =>
        fetchUserMonthAggregate({ params: { uid, monthId } }),
      ),
    ]);
    if (update !== latestUpdate) return;

    const workoutCountByDate = Object.assign({}, ...months.map((month) => month?.workoutCountByDate ?? {}));
    setTimeline(buildHomeWidgetTimeline({ user, week, stats, workoutCountByDate }, now));
  } catch (error) {
    // The widgets keep their last data, which already covers the days ahead.
    console.warn("Failed to refresh Home Screen widgets:", error);
  }
};

/** Removes the user's progress from the widgets, for signing out. */
export const clearHomeWidgets = (): void => {
  if (Platform.OS !== "ios") return;
  latestUpdate++;
  try {
    setTimeline([{ date: new Date(), props: EMPTY_WIDGET_STATE }]);
  } catch (error) {
    console.warn("Failed to clear Home Screen widgets:", error);
  }
};
