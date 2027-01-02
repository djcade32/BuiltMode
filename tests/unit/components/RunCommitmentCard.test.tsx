import RunCommitmentCard from "@/components/workout/RunCommitmentCard";
import { render } from "@testing-library/react-native";
import React from "react";

const run = {
  distance: "3.11",
  unit: "MILES",
  stats: [{ label: "PACE /MI", value: "8:12" }, { label: "TIME", value: "25:31" }],
};
const week = { kind: "official" as const, activeDays: 4, targetDays: 5, streakWeeks: 0, weekId: "2026-12-28" };

test("shows the run and the days trained this week", () => {
  const view = render(<RunCommitmentCard run={run} week={week} handle="@runner" />);
  for (const text of ["3.11", "MILES", "8:12", "25:31", "WEEKLY TARGET", "/5", "DAYS", "@runner"]) {
    expect(view.getByText(text)).toBeTruthy();
  }
  expect(view.queryByText(/treadmill/i)).toBeNull();
});

test("says when the target is met and shows the streak", () => {
  const view = render(<RunCommitmentCard run={run} week={{ ...week, activeDays: 5, streakWeeks: 6 }} />);
  expect(view.getByText("WEEKLY TARGET MET")).toBeTruthy();
  expect(view.getByText("6-WEEK STREAK")).toBeTruthy();
});

test("shows a practice week without a count, and no week when it isn't known", () => {
  const view = render(<RunCommitmentCard run={run} week={{ kind: "practice" }} />);
  expect(view.getByText("PRACTICE WEEK")).toBeTruthy();
  view.rerender(<RunCommitmentCard run={run} />);
  expect(view.queryByText(/WEEK/)).toBeNull();
});
