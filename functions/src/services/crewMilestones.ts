import type { FeedItem } from "@builtmode/shared/schemas/social";
import {
  Crew,
  CREW_MILESTONE_THRESHOLDS,
  CrewMilestone,
  CrewMilestones,
  CrewMilestoneType,
  CrewRecapSummary,
  isFullCrewWeek,
} from "@builtmode/shared/types/crew";
import { Timestamp } from "firebase-admin/firestore";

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

/** The feed post for a milestone. The crew is its author, and only members can see it. */
export function getCrewMilestonePost(crew: Crew, { type, threshold, weekId, earnedAtMs }: CrewMilestone): FeedItem {
  const earnedAt = Timestamp.fromMillis(earnedAtMs);
  const id = `${type}_${threshold}_${weekId}`;
  return {
    feedItemId: `crew_milestone_${crew.crewId}_${id}`,
    actorUid: crew.crewId, actorUsername: "", actorDisplayName: crew.name, actorAvatarUrl: null,
    type: "crew_milestone", crewMilestoneType: type, visibility: "friends",
    milestone: { id, threshold, achievedAt: earnedAtMs },
    workoutType: null, workoutName: null, durationSeconds: null, exerciseCount: null, totalSets: null,
    isPracticeWeek: false, completedAt: earnedAt, weekId, localDateKey: null, modeScore: null,
    weeklyTargetDays: null, weeklyProgress: null, currentWeekStreak: null, caption: null, photoUrl: null,
    respectCount: 0, createdAt: earnedAt, updatedAt: earnedAt,
  };
}
