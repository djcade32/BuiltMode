import {
  CREW_MILESTONE_THRESHOLDS,
  CrewMilestones,
  CrewMilestoneType,
  CrewRecapSummary,
  isFullCrewWeek,
} from "@builtmode/shared/types/crew";

const NO_MILESTONES: CrewMilestones = { fullWeeks: 0, targetsMet: 0, earned: [] };

type FinishedWeek = {
  weekId: string;
  summary: CrewRecapSummary;
  /** The crew streak before and after this week. */
  previousStreakWeeks: number;
  streakWeeks: number;
  earnedAtMs: number;
};

/** Adds a finished week to the crew's totals, along with any milestones it earned. */
export function getNextCrewMilestones(previous: CrewMilestones = NO_MILESTONES, week: FinishedWeek): CrewMilestones {
  const fullWeeks = previous.fullWeeks + (isFullCrewWeek(week.summary) ? 1 : 0);
  const targetsMet = previous.targetsMet + week.summary.membersMetTarget;

  // A milestone is earned in the week its number is reached or passed. Targets Met can
  // jump by several at once. A crew streak starts over, so it can earn its milestones again.
  const getEarned = (type: CrewMilestoneType, before: number, after: number) =>
    CREW_MILESTONE_THRESHOLDS[type]
      .filter((threshold) => before < threshold && threshold <= after)
      .map((threshold) => ({ type, threshold, weekId: week.weekId, earnedAtMs: week.earnedAtMs }));

  return {
    fullWeeks,
    targetsMet,
    earned: [
      ...previous.earned,
      ...getEarned("crew_streak", week.previousStreakWeeks, week.streakWeeks),
      ...getEarned("full_weeks", previous.fullWeeks, fullWeeks),
      ...getEarned("targets_met", previous.targetsMet, targetsMet),
    ],
  };
}
