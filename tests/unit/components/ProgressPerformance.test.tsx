import ExerciseProgressSection from "@/components/progress/ExerciseProgressSection";
import MusclesTrainedCard from "@/components/progress/MusclesTrainedCard";
import RecentRecordsSection from "@/components/progress/RecentRecordsSection";
import TrainingBreakdownCard from "@/components/progress/TrainingBreakdownCard";
import { fireEvent, render, screen } from "@testing-library/react-native";
import React from "react";

const mockPush = jest.fn();
const mockRecent = jest.fn();
const mockMostTrained = jest.fn();
const mockBreakdown = jest.fn();
const mockMuscles = jest.fn();

jest.mock("expo-router", () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock("@/hooks/workouts/useExerciseStats", () => ({
  useRecentRecords: (...args: any[]) => mockRecent(...args),
  useMostTrainedExercises: (...args: any[]) => mockMostTrained(...args),
}));
jest.mock("@/hooks/progress/useTrainingBreakdown", () => ({
  useTrainingBreakdown: (...args: any[]) => mockBreakdown(...args),
}));
jest.mock("@/hooks/progress/useMusclesTrained", () => ({
  useMusclesTrained: (...args: any[]) => mockMuscles(...args),
}));

const at = { seconds: new Date("2026-12-09T18:00:00Z").getTime() / 1000, nanoseconds: 0 };
const bench = {
  uid: "user-123",
  exerciseId: "bench-press",
  name: "Bench Press",
  metricType: "weight_reps",
  totalSessions: 24,
  lastSessionId: "s2",
  lastPerformedAt: at,
  records: {
    bestSet: { score: 119.3, set: { id: "a", weight: 225, reps: 5 }, units: "lbs", sessionId: "s1", achievedAt: at },
    maxWeight: { score: 106.6, set: { id: "b", weight: 235, reps: 1 }, units: "lbs", sessionId: "s2", achievedAt: at },
  },
  latestRecord: { type: "maxWeight", achievedAt: at },
};

const loaded = (data: unknown) => ({ isPending: false, isError: false, data, refetch: jest.fn() });

beforeEach(() => jest.clearAllMocks());

test("Recent PRs shows the record that was last beaten, not the headline one", () => {
  mockRecent.mockReturnValue(loaded([bench]));
  render(<RecentRecordsSection uid="user-123" />);
  expect(mockRecent).toHaveBeenCalledWith("user-123");
  expect(screen.getByText("235")).toBeTruthy();
  expect(screen.getByText(/^Max weight 235 lbs × 1/)).toBeTruthy();
});

test("Recent PRs explains itself before any record is beaten", () => {
  mockRecent.mockReturnValue(loaded([]));
  render(<RecentRecordsSection uid="user-123" />);
  expect(screen.getByText("Beat one of your records and it shows up here.")).toBeTruthy();
});

test("Exercise Progress lists most trained by sessions and opens search with the keyboard up", () => {
  mockMostTrained.mockReturnValue(loaded([bench]));
  render(<ExerciseProgressSection uid="user-123" />);
  expect(screen.getByText("MOST TRAINED")).toBeTruthy();
  expect(screen.getByText("24 sessions")).toBeTruthy();

  fireEvent.press(screen.getByLabelText("Search your exercises"));
  expect(mockPush).toHaveBeenCalledWith({ pathname: "/personalRecords", params: { search: "true" } });
  fireEvent.press(screen.getByLabelText("View all exercises"));
  expect(mockPush).toHaveBeenCalledWith("/personalRecords");
});

test("Training Breakdown lists each type with its share and count", () => {
  mockBreakdown.mockReturnValue(loaded({
    total: 4,
    rows: [
      { type: "strength", label: "Strength", count: 3, percent: 75 },
      { type: "cardio", label: "Cardio", count: 1, percent: 25 },
    ],
  }));
  render(<TrainingBreakdownCard range="12W" />);
  expect(mockBreakdown).toHaveBeenCalledWith("12W");
  expect(screen.getByText("75% · 3 workouts")).toBeTruthy();
  expect(screen.getByText("25% · 1 workout")).toBeTruthy();
});

test("Training Breakdown has an empty state for a range with no workouts", () => {
  mockBreakdown.mockReturnValue(loaded({ total: 0, rows: [] }));
  render(<TrainingBreakdownCard range="4W" />);
  expect(screen.getByText("No workouts in this range yet.")).toBeTruthy();
});

test("Muscles Trained lists the top six until Show all is tapped", () => {
  const muscles = ["chest", "back", "shoulders", "quads", "triceps", "glutes", "calves"];
  mockMuscles.mockReturnValue(loaded(muscles.map((muscle, index) => ({ muscle, workoutCount: 7 - index }))));
  render(<MusclesTrainedCard range="12W" />);
  expect(mockMuscles).toHaveBeenCalledWith("12W");
  expect(screen.getByLabelText("Chest: 7 workouts")).toBeTruthy();
  expect(screen.queryByText("Calves")).toBeNull();

  fireEvent.press(screen.getByText("Show all 7"));
  expect(screen.getByLabelText("Calves: 1 workout")).toBeTruthy();
  fireEvent.press(screen.getByText("Show less"));
  expect(screen.queryByText("Calves")).toBeNull();
});

test("Muscles Trained has an empty state and a retry", () => {
  mockMuscles.mockReturnValue(loaded([]));
  const { rerender } = render(<MusclesTrainedCard range="4W" />);
  expect(screen.getByText("No muscles trained in this range yet.")).toBeTruthy();

  const failed = { ...loaded([]), isError: true };
  mockMuscles.mockReturnValue(failed);
  rerender(<MusclesTrainedCard range="4W" />);
  fireEvent.press(screen.getByText("Unable to load your muscles trained. Tap to retry."));
  expect(failed.refetch).toHaveBeenCalled();
});
