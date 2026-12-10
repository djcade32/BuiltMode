import PersonalRecords from "@/app/(protected)/(tabs)/(profile)/personalRecords";
import { fireEvent, render, screen } from "@testing-library/react-native";
import React from "react";

const mockBack = jest.fn();
const mockList = jest.fn();

jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn(), back: mockBack }) }));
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
jest.mock("@expo/vector-icons", () => ({ FontAwesome6: () => null }));

const at = { seconds: new Date("2026-12-05T18:00:00Z").getTime() / 1000, nanoseconds: 0 };
const pullUps = {
  uid: "user-123",
  exerciseId: "pull-ups",
  name: "Pull Ups",
  metricType: "reps_only",
  totalSessions: 4,
  lastSessionId: "session-1",
  lastPerformedAt: at,
  records: { maxReps: { score: 15, set: { id: "s1", reps: 15 }, units: null, sessionId: "session-1", achievedAt: at } },
};

beforeEach(() => jest.clearAllMocks());

test("lists every exercise's headline record", () => {
  const fetchNextPage = jest.fn();
  mockList.mockReturnValue({
    isPending: false,
    isError: false,
    hasNextPage: true,
    isFetchingNextPage: false,
    fetchNextPage,
    data: { pages: [{ items: [pullUps] }] },
  });
  render(<PersonalRecords />);

  expect(screen.getByText("Pull Ups")).toBeTruthy();
  expect(screen.getByText("15")).toBeTruthy();
  expect(screen.getByText("REPS")).toBeTruthy();

  fireEvent.press(screen.getByLabelText("Back"));
  expect(mockBack).toHaveBeenCalled();
});

test("explains where records come from when there are none", () => {
  mockList.mockReturnValue({ isPending: false, isError: false, data: { pages: [{ items: [] }] } });
  render(<PersonalRecords />);
  expect(screen.getByText("Finish a workout and your personal records will show up here.")).toBeTruthy();
});
