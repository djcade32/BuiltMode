import { CREW_MILESTONE_THRESHOLDS, getCrewMilestoneTitle } from "@builtmode/shared";
import type { CrewDetails, CrewMilestoneType } from "@builtmode/shared";

/** The icon and explanation for each milestone, in the order the screen shows them. */
export const CREW_MILESTONE_INFO = [
  {
    type: "crew_streak",
    icon: "fire",
    name: "Crew Streak",
    unit: ["week", "weeks"],
    description: "Weeks in a row that everyone met their target. A miss starts it over.",
  },
  {
    type: "full_weeks",
    icon: "people-group",
    name: "Full Weeks",
    unit: ["week", "weeks"],
    description: "All the weeks that everyone met their target. A miss never takes these away.",
  },
  {
    type: "targets_met",
    icon: "bullseye",
    name: "Targets Met",
    unit: ["target", "targets"],
    description: "Every weekly target a member has met, added up across the crew.",
  },
] as const;

export const getCrewMilestoneIcon = (type: CrewMilestoneType) =>
  CREW_MILESTONE_INFO.find((info) => info.type === type)!.icon;

export type NextCrewMilestone = {
  type: CrewMilestoneType;
  title: string;
  current: number;
  threshold: number;
  /** For example "1 week to go". */
  remaining: string;
};

/** The next goal for each milestone. One with every level reached is left out. */
export function getNextCrewMilestones({ milestones, summary }: Pick<CrewDetails, "milestones" | "summary">): NextCrewMilestone[] {
  const totals: Record<CrewMilestoneType, number> = {
    crew_streak: summary.streakWeeks,
    full_weeks: milestones.fullWeeks,
    targets_met: milestones.targetsMet,
  };
  return CREW_MILESTONE_INFO.flatMap(({ type, unit: [singular, plural] }) => {
    const current = totals[type];
    const threshold = CREW_MILESTONE_THRESHOLDS[type].find((value) => value > current);
    if (!threshold) return [];
    const left = threshold - current;
    return [{
      type,
      title: getCrewMilestoneTitle({ type, threshold }),
      current,
      threshold,
      remaining: `${left} ${left === 1 ? singular : plural} to go`,
    }];
  });
}
