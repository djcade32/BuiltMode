import dayjs from "@/lib/dayjs";
import type { CrewPledge } from "@builtmode/shared";

/** "Starts Monday, Dec 21", "Week 2 of 4" or "Finished" */
export function getPledgeStage({ isFinished, weekNumber, weeks, startWeekId }: CrewPledge): string {
  if (isFinished) return "Finished";
  if (weekNumber === 0) return `Starts ${dayjs(startWeekId).format("dddd, MMM D")}`;
  return `Week ${weekNumber} of ${weeks}`;
}

/** "3 of 4 weeks kept", or null before any week has counted. */
export function getPledgeResult({ weeksKept, weeksCounted }: CrewPledge): string | null {
  if (weeksCounted === 0) return null;
  return `${weeksKept} of ${weeksCounted} ${weeksCounted === 1 ? "week" : "weeks"} kept`;
}
