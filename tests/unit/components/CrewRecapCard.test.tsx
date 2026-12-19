import { render, screen } from "@testing-library/react-native";
import React from "react";
import CrewRecapCard, { formatRecapWeek, getRecapMemberStatus, getRecapTrend } from "@/components/crews/CrewRecapCard";
import type { CrewRecapMember, CrewWeeklyRecap } from "@builtmode/shared";

jest.mock("@expo/vector-icons", () => ({ Feather: "Feather" }));

const member = (overrides: Partial<CrewRecapMember> = {}): CrewRecapMember => ({
  uid: "norman", displayName: "Norman", weeklyTargetDays: 4, activeDays: 4, metTarget: true,
  isDeloadWeek: false, isPracticeWeek: false, streakWeeks: 0, ...overrides,
});

const recap = (overrides: Partial<CrewWeeklyRecap> = {}): CrewWeeklyRecap => ({
  weekId: "2026-12-07",
  members: [member(), member({ uid: "andre", displayName: "Andre", activeDays: 2, metTarget: false })],
  summary: { membersCounted: 2, membersMetTarget: 1 },
  previousSummary: null,
  crewWorkout: null,
  ...overrides,
});

test("labels the week from Monday to Sunday", () => {
  expect(formatRecapWeek("2026-12-28")).toBe("Dec 28 – Jan 3");
});

test.each([
  [member(), "Met target · 4 of 4 days"],
  [member({ activeDays: 2, metTarget: false }), "2 of 4 days"],
  [member({ isDeloadWeek: true, metTarget: false }), "Recovery week"],
  [member({ isPracticeWeek: true, metTarget: false }), "Getting started"],
])("describes a member's week", (week, status) => {
  expect(getRecapMemberStatus(week)).toBe(status);
});

test.each([
  [null, null],
  [{ membersCounted: 0, membersMetTarget: 0 }, null],
  [{ membersCounted: 2, membersMetTarget: 0 }, "Up from 0 the week before"],
  [{ membersCounted: 2, membersMetTarget: 2 }, "Down from 2 the week before"],
  [{ membersCounted: 3, membersMetTarget: 1 }, "Same as the week before"],
])("compares with the week before %o", (previousSummary, trend) => {
  expect(getRecapTrend(recap({ previousSummary }))).toBe(trend);
});

test("shows the crew's total and each member's week, with streaks", () => {
  render(<CrewRecapCard recap={recap({ members: [member({ streakWeeks: 6 }), recap().members[1]] })} />);
  expect(screen.getByLabelText("Last week, 1 of 2 members met their target")).toBeTruthy();
  expect(screen.getByText("6-week streak")).toBeTruthy();
  expect(screen.getByText("2 of 4 days")).toBeTruthy();
});

test("shows a dash instead of 0 / 0 when nobody was counted", () => {
  render(<CrewRecapCard recap={recap({ summary: { membersCounted: 0, membersMetTarget: 0 } })} />);
  expect(screen.getByLabelText("No members were counted last week")).toBeTruthy();
  expect(screen.getByText("–")).toBeTruthy();
});

test.each([
  [1, "Crew workout: 1 of 2 finished Leg Day"],
  [2, "Crew workout: all 2 finished Leg Day"],
  [0, "Crew workout: 0 of 2 finished Leg Day"],
])("shows how many finished the crew workout (%i)", (finishedCount, line) => {
  render(<CrewRecapCard recap={recap({ crewWorkout: { name: "Leg Day", finishedCount } })} />);
  expect(screen.getByText(line)).toBeTruthy();
});

test("leaves the crew workout out when none was picked", () => {
  render(<CrewRecapCard recap={recap()} />);
  expect(screen.queryByText(/Crew workout/)).toBeNull();
});
