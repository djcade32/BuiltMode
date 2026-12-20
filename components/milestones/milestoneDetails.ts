import { getCrewMilestoneIcon } from "@/lib/crews/milestones";
import { Milestone } from "@/packages/shared/src/schemas/milestone";
import { getCrewMilestoneTitle } from "@builtmode/shared";
import type { CrewMilestoneType } from "@builtmode/shared";

/**
 * Icon and copy for each milestone type. Feed posts and history cards both
 * read from here so their wording and icons always match.
 */
export function getMilestoneDetails(type: Milestone["type"] | CrewMilestoneType, threshold: number) {
  switch (type) {
    case "mode_score_milestone":
      return {
        icon: "gauge-high",
        unit: "MODE SCORE",
        title: `Mode Score ${threshold} Reached`,
        description: "A lifetime achievement in consistency.",
      };
    case "activity_days_milestone":
      return {
        icon: "calendar-check",
        unit: "ACTIVE DAYS",
        title: `${threshold} Active Days`,
        description: `${threshold} days of showing up.`,
      };
    case "week_streak_milestone":
      return {
        icon: "fire",
        unit: "WEEK STREAK",
        title: `${threshold}-Week Streak`,
        description: `${threshold} qualifying weeks of meeting a weekly training target.`,
      };
    case "crew_streak":
      return {
        icon: getCrewMilestoneIcon(type),
        unit: "WEEK STREAK",
        title: getCrewMilestoneTitle({ type, threshold }),
        description: `Everyone met their target ${threshold} weeks in a row.`,
      };
    case "full_weeks":
      return {
        icon: getCrewMilestoneIcon(type),
        unit: "FULL WEEKS",
        title: getCrewMilestoneTitle({ type, threshold }),
        description: `Everyone met their target in ${threshold} weeks.`,
      };
    case "targets_met":
      return {
        icon: getCrewMilestoneIcon(type),
        unit: "TARGETS MET",
        title: getCrewMilestoneTitle({ type, threshold }),
        description: `${threshold} weekly targets met together.`,
      };
  }
}
