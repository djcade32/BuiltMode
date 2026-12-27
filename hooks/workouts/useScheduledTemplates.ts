import { useWorkoutActivity } from "@/hooks/user/useWorkoutActivity";
import dayjs from "@/lib/dayjs";
import { getScheduledTemplates } from "@/services/template-service";
import { useUserStore } from "@/stores/user-store";
import { useQuery } from "@tanstack/react-query";

/** The templates that have days set. Its key starts like the template list's, so both refresh together. */
export function useScheduledTemplates() {
  const uid = useUserStore((state) => state.user?.uid) ?? "";
  return useQuery({
    queryKey: ["templates", uid, "scheduled"],
    queryFn: () => getScheduledTemplates(uid),
    enabled: !!uid,
  });
}

/** The template set for today, or undefined once the user has trained today. */
export function useTodaysTemplate() {
  const timezone = useUserStore((state) => state.user?.homeTimezone);
  const { data: templates } = useScheduledTemplates();
  // Also re-renders when the date changes, so a new day shows its own template.
  const { data: workoutCountByDate } = useWorkoutActivity();
  if (!timezone || !workoutCountByDate) return undefined;

  const today = dayjs().tz(timezone);
  if (workoutCountByDate[today.format("YYYY-MM-DD")]) return undefined;
  return templates?.find((template) => template.weekdays?.includes(today.isoWeekday()));
}
