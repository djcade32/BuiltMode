import PersonalRecordsSection from "@/components/profile/PersonalRecordsSection";
import { fireEvent, render, screen } from "@testing-library/react-native";
import React from "react";

const mockPush = jest.fn();
const mockList = jest.fn();

jest.mock("expo-router", () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock("@/hooks/workouts/useExerciseStats", () => ({
  useExerciseStatsListInfinite: (...args: any[]) => mockList(...args),
}));
jest.mock("@/stores/user-store", () => ({
  useUserStore: (selector: any) => selector({ user: { uid: "user-123" } }),
}));
jest.mock("@/components/themed-text", () => {
  const { Text } = require("react-native");
  return { ThemedText: ({ children, ...props }: any) => <Text {...props}>{children}</Text> };
});
jest.mock("@expo/vector-icons", () => ({ Feather: () => null }));

const KG_PER_LB = 0.45359237;
const at = { seconds: new Date("2026-12-09T18:00:00Z").getTime() / 1000, nanoseconds: 0 };
const stats = (exerciseId: string, name: string) => ({
  uid: "user-123",
  exerciseId,
  name,
  metricType: "weight_reps",
  totalSessions: 3,
  lastSessionId: "session-1",
  lastPerformedAt: at,
  records: {
    bestSet: {
      score: 225 * KG_PER_LB * (1 + 5 / 30),
      set: { id: "s1", weight: 225, reps: 5 },
      units: "lbs",
      sessionId: "session-1",
      achievedAt: at,
    },
  },
});

beforeEach(() => jest.clearAllMocks());

test("is hidden until the user has records", () => {
  mockList.mockReturnValue({ isPending: false, isError: false, data: { pages: [{ items: [] }] } });
  render(<PersonalRecordsSection />);
  expect(screen.queryByText("PERSONAL RECORDS")).toBeNull();
});

test("skips completion-only activities so three exercises with PRs still show", () => {
  const yoga = { ...stats("yoga", "Yoga"), metricType: "completion", records: {} };
  const lifts = ["Bench Press", "Back Squat", "Deadlift", "Barbell Row"].map((name) => stats(name, name));
  mockList.mockReturnValue({ isPending: false, isError: false, data: { pages: [{ items: [yoga, ...lifts] }] } });
  render(<PersonalRecordsSection />);

  expect(screen.queryByText("Yoga")).toBeNull();
  expect(screen.getByText("Deadlift")).toBeTruthy();
  expect(screen.queryByText("Barbell Row")).toBeNull();
});

test("is hidden when only completion-only activities are logged", () => {
  const yoga = { ...stats("yoga", "Yoga"), metricType: "completion", records: {} };
  mockList.mockReturnValue({ isPending: false, isError: false, data: { pages: [{ items: [yoga] }] } });
  render(<PersonalRecordsSection />);
  expect(screen.queryByText("PERSONAL RECORDS")).toBeNull();
});

test("shows the most recently trained exercises and opens their PR screen", () => {
  mockList.mockReturnValue({
    isPending: false,
    isError: false,
    data: { pages: [{ items: [stats("bench-press", "Bench Press"), stats("back-squat", "Back Squat")] }] },
  });
  render(<PersonalRecordsSection />);

  expect(mockList).toHaveBeenCalledWith("user-123", 20);
  expect(screen.getByText("Bench Press")).toBeTruthy();
  expect(screen.getAllByText("263")).toHaveLength(2);
  expect(screen.getAllByText("EST. 1RM LBS")).toHaveLength(2);

  fireEvent.press(screen.getByLabelText("View Back Squat records"));
  expect(mockPush).toHaveBeenCalledWith({
    pathname: "/exercise/[exerciseId]",
    params: { exerciseId: "back-squat", name: "Back Squat", metricType: "weight_reps" },
  });

  fireEvent.press(screen.getByLabelText("View all personal records"));
  expect(mockPush).toHaveBeenCalledWith("/personalRecords");
});
