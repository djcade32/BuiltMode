import { Milestone } from "@/packages/shared/src/schemas/milestone";

/**
 * Icon and copy for each milestone type. Feed posts and history cards both
 * read from here so their wording and icons always match.
 */
export function getMilestoneDetails(type: Milestone["type"], threshold: number) {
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
  }
}
