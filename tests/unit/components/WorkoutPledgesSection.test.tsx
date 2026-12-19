import WorkoutPledgesSection from "@/components/crews/WorkoutPledgesSection";
import { useQuery } from "@/hooks/useQuery";
import type { CrewPledge } from "@builtmode/shared";
import { render, screen } from "@testing-library/react-native";
import React from "react";

jest.mock("@/hooks/useQuery", () => ({ useQuery: jest.fn() }));
jest.mock("@/services/crew-service", () => ({ getWorkoutPledges: jest.fn() }));

const workoutPledge = (crewName: string, daysThisWeek: number) => ({
  crewName,
  pledge: {
    pledgeId: crewName, exercises: [{ exerciseId: "back-squat", name: "Back Squat", metricType: "weight_reps" }],
    timesPerWeek: 3, weeks: 4, weekNumber: 2, daysThisWeek, isFinished: false,
  } as CrewPledge,
});
const showSection = (data: unknown) => {
  (useQuery as jest.Mock).mockReturnValue({ data });
  render(<WorkoutPledgesSection sessionId="s1" />);
};

test("shows progress for each crew's pledge", () => {
  showSection([workoutPledge("The Iron Crew", 2), workoutPledge("Night Crew", 1)]);
  expect(screen.getByText("The Iron Crew")).toBeTruthy();
  expect(screen.getByText("2 of 3 this week")).toBeTruthy();
  expect(screen.getByText("Night Crew")).toBeTruthy();
  expect(screen.getByText("1 of 3 this week")).toBeTruthy();
  expect(screen.getAllByText("Week 2 of 4")).toHaveLength(2);
});

test.each([3, 4])("says the week is kept after %i of 3 days", (days) => {
  showSection([workoutPledge("The Iron Crew", days)]);
  expect(screen.getByText("Kept this week")).toBeTruthy();
  expect(screen.queryByText(/of 3 this week/)).toBeNull();
});

test.each([["nothing counted", []], ["loading or failed", undefined]])("is hidden when %s", (_, data) => {
  showSection(data);
  expect(screen.toJSON()).toBeNull();
});
