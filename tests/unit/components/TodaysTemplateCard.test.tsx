import TodaysTemplateCard from "@/components/home/TodaysTemplateCard";
import { useUserStore } from "@/stores/user-store";
import { useWorkoutStore } from "@/stores/workout-store";
import { fireEvent, render, screen } from "@testing-library/react-native";
import React from "react";
import { resetWorkoutStore } from "../../test-utils/reset-workout-store";
import { makeExercise } from "../../test-utils/workout-fixtures";

const mockPush = jest.fn();
let mockTemplates: any[] | undefined;
let mockWorkoutCounts: Record<string, number> | undefined;
jest.mock("expo-router", () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock("@/services/template-service", () => ({ getScheduledTemplates: jest.fn() }));
jest.mock("@tanstack/react-query", () => ({ useQuery: () => ({ data: mockTemplates }) }));
jest.mock("@/hooks/user/useWorkoutActivity", () => ({ useWorkoutActivity: () => ({ data: mockWorkoutCounts }) }));

const exercises = ["a", "b"].map((id) => makeExercise({ id, units: "lbs" }));
const pushDay = { id: "push", name: "Push Day", exercises, workoutType: "strength", notes: "Go steady", weekdays: [1, 4] };
const pullDay = { ...pushDay, id: "pull", name: "Pull Day", weekdays: [5] };

beforeEach(() => {
  resetWorkoutStore();
  jest.clearAllMocks();
  // 11 PM on Thursday in New York, when it is already Friday in UTC.
  jest.useFakeTimers({ now: new Date("2026-11-13T04:00:00Z") });
  useUserStore.setState({ user: { uid: "u1", homeTimezone: "America/New_York" } as any });
  mockTemplates = [pullDay, pushDay];
  mockWorkoutCounts = {};
});
afterEach(() => jest.useRealTimers());

test("offers the template for today in the home timezone and opens the start screen", () => {
  render(<TodaysTemplateCard />);
  expect(screen.getByText("Push Day")).toBeTruthy();
  expect(screen.getByText("2 exercises")).toBeTruthy();
  expect(screen.queryByText("Pull Day")).toBeNull();

  fireEvent.press(screen.getByLabelText("Start Push Day"));
  expect(useWorkoutStore.getState().initialWorkout).toEqual({
    name: "Push Day", exercises, workoutType: "strength", notes: "Go steady",
  });
  expect(mockPush).toHaveBeenCalledWith("/(protected)/(tabs)/(workout)/confirmWorkout");
});

test("disappears after any workout today, but not after one yesterday", () => {
  mockWorkoutCounts = { "2026-11-11": 1 };
  const view = render(<TodaysTemplateCard />);
  expect(view.getByText("Push Day")).toBeTruthy();

  mockWorkoutCounts = { "2026-11-12": 1 };
  view.rerender(<TodaysTemplateCard />);
  expect(view.toJSON()).toBeNull();
});

test("shows nothing when no template is set for today or the data is still loading", () => {
  mockTemplates = [pullDay];
  const view = render(<TodaysTemplateCard />);
  expect(view.toJSON()).toBeNull();

  mockTemplates = [pushDay];
  mockWorkoutCounts = undefined;
  view.rerender(<TodaysTemplateCard />);
  expect(view.toJSON()).toBeNull();
});
