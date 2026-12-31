import PersonalRecords from "@/app/(protected)/personalRecords";
import { fireEvent, render, screen } from "@testing-library/react-native";
import React from "react";

const mockBack = jest.fn();
const mockAll = jest.fn();
let mockParams: { search?: string } = {};

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: jest.fn(), back: mockBack }),
  useLocalSearchParams: () => mockParams,
}));
jest.mock("@/hooks/workouts/useExerciseStats", () => ({
  useAllExerciseStats: (...args: any[]) => mockAll(...args),
}));
jest.mock("@/hooks/workouts/useCustomExercises", () => ({
  useCustomExercises: () => ({
    exercises: [{ id: "abc", name: "Pull Up Ladder", type: "strength", metricType: "reps_only" }],
  }),
}));
jest.mock("@/stores/user-store", () => ({
  useUserStore: (selector: any) => selector({ user: { uid: "user-123" } }),
}));
jest.mock("@/components/themed-text", () => {
  const { Text } = require("react-native");
  return { ThemedText: ({ children, ...props }: any) => <Text {...props}>{children}</Text> };
});
jest.mock("@expo/vector-icons", () => ({ FontAwesome6: () => null, MaterialIcons: () => null }));

const at = { seconds: new Date("2026-12-05T18:00:00Z").getTime() / 1000, nanoseconds: 0 };
const exercise = (exerciseId: string, name: string, reps: number) => ({
  uid: "user-123",
  exerciseId,
  name,
  metricType: "reps_only",
  totalSessions: 4,
  lastSessionId: "session-1",
  lastPerformedAt: at,
  records: { maxReps: { score: reps, set: { id: "s1", reps }, units: null, sessionId: "session-1", achievedAt: at } },
});
const pullUps = exercise("pull-ups", "Pull Ups", 15);
const pushUps = exercise("push-ups", "Push Ups", 40);

beforeEach(() => {
  jest.clearAllMocks();
  mockParams = {};
});

test("lists every exercise's headline record", () => {
  mockAll.mockReturnValue({ isPending: false, isError: false, data: [pullUps] });
  render(<PersonalRecords />);

  expect(mockAll).toHaveBeenCalledWith("user-123");
  expect(screen.getByText("Pull Ups")).toBeTruthy();
  expect(screen.getByText("15")).toBeTruthy();
  expect(screen.getByText("REPS")).toBeTruthy();

  fireEvent.press(screen.getByLabelText("Back"));
  expect(mockBack).toHaveBeenCalled();
});

test("search filters exercises by name, ignoring case", () => {
  mockAll.mockReturnValue({ isPending: false, isError: false, data: [pullUps, pushUps] });
  render(<PersonalRecords />);

  fireEvent.changeText(screen.getByLabelText("Search your exercises"), "PULL");
  expect(screen.getByText("Pull Ups")).toBeTruthy();
  expect(screen.queryByText("Push Ups")).toBeNull();

  fireEvent.changeText(screen.getByLabelText("Search your exercises"), "zzz");
  expect(screen.getByText('No exercises match "zzz".')).toBeTruthy();
});

test("search also finds library and custom exercises not logged yet, after logged ones", () => {
  mockAll.mockReturnValue({ isPending: false, isError: false, data: [pullUps] });
  render(<PersonalRecords />);

  fireEvent.changeText(screen.getByLabelText("Search your exercises"), "pull up");
  const names = screen.getAllByLabelText(/^View .* records$/).map((row) => row.props.accessibilityLabel);
  // Logged first, then the rest alphabetically, with no duplicate for the logged one.
  expect(names[0]).toBe("View Pull Ups records");
  expect(names).toContain("View Pull Up Ladder records");
  expect(names.filter((name: string) => name === "View Pull Ups records")).toHaveLength(1);
  expect(screen.getAllByText("Not logged yet").length).toBe(names.length - 1);

  // Not shown before searching.
  fireEvent.changeText(screen.getByLabelText("Search your exercises"), "");
  expect(screen.queryByText("Not logged yet")).toBeNull();
});

test("completion-only activities appear only in a search, and only once logged", () => {
  const yoga = { ...exercise("yoga", "Yoga", 0), metricType: "completion", totalSessions: 24, records: {} };
  mockAll.mockReturnValue({ isPending: false, isError: false, data: [yoga, pullUps] });
  render(<PersonalRecords />);
  expect(screen.queryByText("Yoga")).toBeNull();
  expect(screen.getByText("Pull Ups")).toBeTruthy();

  fireEvent.changeText(screen.getByLabelText("Search your exercises"), "yoga");
  expect(screen.getByText("Yoga")).toBeTruthy();
  expect(screen.getByText("24 sessions")).toBeTruthy();

  // Sauna is in the library but not logged.
  fireEvent.changeText(screen.getByLabelText("Search your exercises"), "sauna");
  expect(screen.getByText('No exercises match "sauna".')).toBeTruthy();
});

test("opens with the keyboard up when coming from the Progress search bar", () => {
  mockParams = { search: "true" };
  mockAll.mockReturnValue({ isPending: false, isError: false, data: [pullUps] });
  render(<PersonalRecords />);
  expect(screen.getByLabelText("Search your exercises").props.autoFocus).toBe(true);
});

test("explains where records come from when there are none", () => {
  mockAll.mockReturnValue({ isPending: false, isError: false, data: [] });
  render(<PersonalRecords />);
  expect(screen.getByText("Finish a workout and your personal records will show up here.")).toBeTruthy();
});
