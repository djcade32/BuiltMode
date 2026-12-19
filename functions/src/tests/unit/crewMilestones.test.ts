/// <reference types="jest" />
import type { CrewMilestones } from "@builtmode/shared/types/crew";
import { getNextCrewMilestones } from "../../services/crewMilestones.js";

const WEEK = "2026-12-07";
const saved = (fullWeeks: number, targetsMet: number): CrewMilestones => ({ fullWeeks, targetsMet, earned: [] });
/** A finished week. The streak doesn't change unless the test says so. */
const week = (membersCounted: number, membersMetTarget: number, previousStreakWeeks = 0, streakWeeks = previousStreakWeeks) =>
  ({ weekId: WEEK, summary: { membersCounted, membersMetTarget }, previousStreakWeeks, streakWeeks, earnedAtMs: 1 });
const titles = ({ earned }: CrewMilestones) => earned.map(({ type, threshold }) => `${type} ${threshold}`);

test("adds up full weeks and targets met, even when someone misses", () => {
  expect(getNextCrewMilestones(undefined, week(3, 3))).toEqual(saved(1, 3));
  expect(getNextCrewMilestones(saved(1, 3), week(3, 2))).toEqual(saved(1, 5));
});

test("a week with one counted member isn't a full week, but their target still counts", () => {
  expect(getNextCrewMilestones(saved(9, 0), week(1, 1))).toEqual(saved(9, 1));
});

test("earns a milestone when its number is reached or passed, and only once", () => {
  expect(titles(getNextCrewMilestones(saved(9, 23), week(5, 5)))).toEqual(["full_weeks 10", "targets_met 25"]);
  expect(titles(getNextCrewMilestones(saved(10, 28), week(5, 5)))).toEqual([]);
});

test("a paused streak doesn't earn its milestone again, but a new streak does", () => {
  const first = getNextCrewMilestones(undefined, week(2, 2, 3, 4));
  expect(titles(first)).toEqual(["crew_streak 4"]);
  expect(first.earned[0]).toMatchObject({ weekId: WEEK, earnedAtMs: 1 });

  const paused = getNextCrewMilestones(first, week(0, 0, 4, 4));
  expect(titles(paused)).toEqual(["crew_streak 4"]);
  expect(titles(getNextCrewMilestones(paused, week(2, 2, 3, 4)))).toEqual(["crew_streak 4", "crew_streak 4"]);
});
