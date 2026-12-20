import { getNextCrewMilestones } from "@/lib/crews/milestones";
import type { CrewDetails } from "@builtmode/shared";

const crew = (streakWeeks: number, fullWeeks: number, targetsMet: number) => ({
  summary: { membersCounted: 0, membersMetTarget: 0, streakWeeks, bestStreakWeeks: streakWeeks },
  milestones: { fullWeeks, targetsMet, earned: [] },
}) satisfies Pick<CrewDetails, "summary" | "milestones">;

test("shows the next goal for each milestone", () => {
  expect(getNextCrewMilestones(crew(3, 12, 68))).toEqual([
    { type: "crew_streak", title: "4-Week Crew Streak", current: 3, threshold: 4, remaining: "1 week to go" },
    { type: "full_weeks", title: "25 Full Weeks", current: 12, threshold: 25, remaining: "13 weeks to go" },
    { type: "targets_met", title: "100 Targets Met", current: 68, threshold: 100, remaining: "32 targets to go" },
  ]);
});

test("moves to the next goal once one is reached, and leaves out a finished milestone", () => {
  expect(getNextCrewMilestones(crew(52, 10, 1000)).map((next) => next.title)).toEqual(["25 Full Weeks"]);
});
