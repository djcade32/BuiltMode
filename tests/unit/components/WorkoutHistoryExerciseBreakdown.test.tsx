import WorkoutHistoryExerciseBreakdown from "@/components/workout/workoutHistory/WorkoutHistoryExerciseBreakdown";
import type { Exercise } from "@/packages/shared/src";
import { render, screen } from "@testing-library/react-native";
import React from "react";

jest.mock("@/components/themed-text", () => {
  const { Text } = require("react-native");
  return { ThemedText: ({ children, ...props }: any) => <Text {...props}>{children}</Text> };
});
jest.mock("@expo/vector-icons", () => ({ FontAwesome: () => null, MaterialCommunityIcons: () => null }));

const bench = (overrides: Partial<Exercise> = {}): Exercise => ({
  id: "bench",
  name: "Bench Press",
  metricType: "weight_reps",
  units: "lbs",
  sets: [{ id: "s1", weight: 135, reps: 8 }],
  ...overrides,
});

test("shows the configured rest between sets", () => {
  render(<WorkoutHistoryExerciseBreakdown exercise={bench({ restSeconds: 90 })} showNotes={false} />);
  expect(screen.getByText("Rest between sets: 1:30")).toBeTruthy();
});

test("shows no rest when none was configured", () => {
  render(<WorkoutHistoryExerciseBreakdown exercise={bench()} showNotes={false} />);
  expect(screen.queryByText(/Rest between/)).toBeNull();
});

test("leaves a superset member's rest to its superset summary", () => {
  render(<WorkoutHistoryExerciseBreakdown exercise={bench({ restSeconds: 90 })} showNotes={false} supersetLabel="A1" />);
  expect(screen.queryByText(/Rest between/)).toBeNull();
});

test.each([undefined, "A1"])("shows the exercise's rep range (superset label: %s)", (supersetLabel) => {
  render(<WorkoutHistoryExerciseBreakdown showNotes={false} supersetLabel={supersetLabel}
    exercise={bench({ repRange: { min: 8, max: 12 } })} />);
  expect(screen.getByText("Rep range: 8–12 reps")).toBeTruthy();
});

test("shows no rep range when none was set", () => {
  render(<WorkoutHistoryExerciseBreakdown exercise={bench()} showNotes={false} />);
  expect(screen.queryByText(/Rep range/)).toBeNull();
});

test("shows a completion-only activity as completed", () => {
  render(<WorkoutHistoryExerciseBreakdown showNotes={false}
    exercise={bench({ name: "Yoga", metricType: "completion", units: null, sets: [{ id: "s1" }] })} />);
  expect(screen.getByText("Completed")).toBeTruthy();
});

test("shows a run's distance, full time and pace", () => {
  render(<WorkoutHistoryExerciseBreakdown showNotes={false} exercise={bench({ name: "Outdoor Running",
    metricType: "distance", units: "mi", sets: [{ id: "s1", distanceMiles: 3, durationSec: 1650 }, { id: "s2", distanceMiles: 1 }] })} />);
  expect(screen.getByText("3 mi · 27:30")).toBeTruthy();
  expect(screen.getByText("9:10 /mi")).toBeTruthy();
  expect(screen.getByText("1 mi")).toBeTruthy();
});
