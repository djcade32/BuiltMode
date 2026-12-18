import { render, screen } from "@testing-library/react-native";
import React from "react";
import CrewAccountabilityCard from "@/components/crews/CrewAccountabilityCard";
import type { CrewDetails } from "@builtmode/shared";

const details = (streakWeeks: number, bestStreakWeeks: number) => ({
  members: [],
  summary: { membersCounted: 3, membersMetTarget: 2, streakWeeks, bestStreakWeeks },
}) as unknown as CrewDetails;

test("shows the crew streak and best streak in weeks", () => {
  render(<CrewAccountabilityCard details={details(6, 8)} viewerUid="norman" />);
  expect(screen.getByLabelText("Crew streak, 6 weeks")).toBeTruthy();
  expect(screen.getByLabelText("Best streak, 8 weeks")).toBeTruthy();
  expect(screen.queryByText("Crew active days")).toBeNull();
});

test("says week for a one-week streak", () => {
  render(<CrewAccountabilityCard details={details(1, 1)} viewerUid="norman" />);
  expect(screen.getByLabelText("Crew streak, 1 week")).toBeTruthy();
  expect(screen.getAllByText("week")).toHaveLength(2);
});
