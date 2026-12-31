import Progress from "@/app/(protected)/(tabs)/(progress)/progress";
import { useProgressData } from "@/hooks/progress/useProgressData";
import { fireEvent, render, screen } from "@testing-library/react-native";

jest.mock("@/hooks/progress/useProgressData", () => ({ useProgressData: jest.fn() }));
jest.mock("@/stores/user-store", () => ({
  useUserStore: (selector: any) => selector({ user: { uid: "user-123" } }),
}));
const mockRefetchQueries = jest.fn();
// One client for every render, like the real hook.
const mockQueryClient = { refetchQueries: mockRefetchQueries };
jest.mock("@tanstack/react-query", () => ({ useQueryClient: () => mockQueryClient }));
let mockIsFocused = true;
jest.mock("expo-router", () => ({ useIsFocused: () => mockIsFocused }));
// jest.mock factories run before this file's variables exist, so each one builds its own stand-in.
jest.mock("@/components/progress/RecentRecordsSection", () => function MockRecentRecords() {
  const { Text } = require("react-native");
  return <Text>Recent PRs section</Text>;
});
jest.mock("@/components/progress/ExerciseProgressSection", () => function MockExerciseProgress() {
  const { Text } = require("react-native");
  return <Text>Exercise progress section</Text>;
});
jest.mock("@/components/progress/TrainingBreakdownCard", () => function MockTrainingBreakdown() {
  const { Text } = require("react-native");
  return <Text>Training breakdown card</Text>;
});
jest.mock("@/components/progress/MusclesTrainedCard", () => function MockMusclesTrained({ range }: { range: string }) {
  const { Text } = require("react-native");
  return <Text>{`Muscles trained card ${range}`}</Text>;
});

const mockRefetch = jest.fn();
const loaded = {
  rangeLabel: "Sep 21 – Dec 11, 2026",
  summary: { workouts: 54, activeDays: 46, adherence: 67 },
  modeScore: {
    points: [
      { weekId: "2026-11-30", value: 42, isCurrent: false },
      { weekId: "2026-12-07", value: 86, isCurrent: true },
    ],
    latest: 86,
    change: 44,
  },
  consistency: { unit: "week", bars: [] },
};

const mockHook = (overrides: object) =>
  jest.mocked(useProgressData).mockReturnValue({
    data: null,
    isLoading: false,
    isError: false,
    refetch: mockRefetch,
    ...overrides,
  } as unknown as ReturnType<typeof useProgressData>);

beforeEach(() => {
  jest.clearAllMocks();
  mockIsFocused = true;
});

test("shows the summary and consistency section for the default 12 week range", () => {
  mockHook({ data: loaded });
  render(<Progress />);
  expect(useProgressData).toHaveBeenLastCalledWith("12W");
  expect(screen.getByText("Sep 21 – Dec 11, 2026")).toBeTruthy();
  expect(screen.getByText("54")).toBeTruthy();
  expect(screen.getByText("67%")).toBeTruthy();
  expect(screen.getByText("CONSISTENCY")).toBeTruthy();
  expect(screen.getByText("+44 since Nov 30")).toBeTruthy();
  expect(screen.getByText("Weekly Consistency")).toBeTruthy();
});

test("switching range loads that range", () => {
  mockHook({ data: loaded });
  render(<Progress />);
  fireEvent.press(screen.getByRole("tab", { name: "All Time" }));
  expect(useProgressData).toHaveBeenLastCalledWith("ALL");
  expect(screen.getByRole("tab", { name: "All Time" })).toBeSelected();
});

test("explains empty charts and missing adherence for a new user", () => {
  mockHook({
    data: {
      ...loaded,
      summary: { workouts: 0, activeDays: 0, adherence: null },
      modeScore: { points: [], latest: null, change: null },
    },
  });
  render(<Progress />);
  expect(screen.getByLabelText("Adherence: not enough data yet")).toBeTruthy();
  expect(screen.getByText("Your trend appears after your second week.")).toBeTruthy();
  expect(screen.getByText("Log a workout to start tracking your consistency.")).toBeTruthy();
});

test("offers a retry when loading fails", () => {
  mockHook({ isError: true });
  render(<Progress />);
  fireEvent.press(screen.getByText("Unable to load your progress. Tap to retry."));
  expect(mockRefetch).toHaveBeenCalled();
});

test("shows the performance sections even when consistency data fails", () => {
  mockHook({ isError: true });
  render(<Progress />);
  expect(screen.getByText("PERFORMANCE")).toBeTruthy();
  expect(screen.getByText("Recent PRs section")).toBeTruthy();
  expect(screen.getByText("Exercise progress section")).toBeTruthy();
  expect(screen.getByText("Training breakdown card")).toBeTruthy();
  expect(screen.getByText("Muscles trained card 12W")).toBeTruthy();
});

test("refetches every section each time the tab is opened, but not while it is in the background", () => {
  mockIsFocused = false;
  mockHook({ data: loaded });
  const { rerender } = render(<Progress />);
  expect(mockRefetchQueries).not.toHaveBeenCalled();

  mockIsFocused = true;
  rerender(<Progress />);
  expect(mockRefetchQueries.mock.calls.map(([filters]) => filters.queryKey[0])).toEqual([
    "progress-weeks",
    "progress-months",
    "user-stats",
    "exercise-recent-records",
    "exercise-most-trained",
    "progress-workout-types",
  ]);

  // Re-rendering while open does not refetch again; leaving and coming back does.
  rerender(<Progress />);
  expect(mockRefetchQueries).toHaveBeenCalledTimes(6);
  mockIsFocused = false;
  rerender(<Progress />);
  mockIsFocused = true;
  rerender(<Progress />);
  expect(mockRefetchQueries).toHaveBeenCalledTimes(12);
});
