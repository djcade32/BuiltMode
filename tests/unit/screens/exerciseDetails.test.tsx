import ExerciseDetails from "@/app/(protected)/exercise/[exerciseId]";
import { fireEvent, render, screen } from "@testing-library/react-native";
import React from "react";

const mockPush = jest.fn();
const mockBack = jest.fn();
const mockStats = jest.fn();
const mockHistory = jest.fn();
const mockWorkouts = jest.fn();
let mockHasActiveWorkout = false;

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: mockPush, back: mockBack }),
  useLocalSearchParams: () => ({ exerciseId: "bench-press", name: "Bench Press", metricType: "weight_reps" }),
}));

jest.mock("@/hooks/workouts/useExerciseStats", () => ({
  useExerciseStats: () => mockStats(),
  useRecordHistory: () => mockHistory(),
  useExerciseWorkoutsInfinite: () => mockWorkouts(),
}));

jest.mock("@/stores/user-store", () => ({
  useUserStore: (selector: any) => selector({ user: { uid: "user-123" } }),
}));

jest.mock("@/stores/workout-store", () => ({
  useWorkoutStore: (selector: any) => selector({ activeWorkoutDraft: mockHasActiveWorkout ? {} : null }),
}));

jest.mock("@/components/themed-text", () => {
  const { Text } = require("react-native");
  return { ThemedText: ({ children, ...props }: any) => <Text {...props}>{children}</Text> };
});

jest.mock("@expo/vector-icons", () => ({ FontAwesome6: () => null }));

const KG_PER_LB = 0.45359237;
const at = (iso: string) => ({ seconds: new Date(iso).getTime() / 1000, nanoseconds: 0 });

const benchStats = {
  uid: "user-123",
  exerciseId: "bench-press",
  name: "Bench Press",
  metricType: "weight_reps",
  totalSessions: 14,
  lastSessionId: "session-2",
  lastPerformedAt: at("2026-12-09T18:00:00Z"),
  records: {
    bestSet: {
      score: 225 * KG_PER_LB * (1 + 5 / 30),
      set: { id: "s1", weight: 225, reps: 5 },
      units: "lbs",
      sessionId: "session-2",
      achievedAt: at("2026-12-09T18:00:00Z"),
    },
    maxWeight: {
      score: 245 * KG_PER_LB,
      set: { id: "s2", weight: 245, reps: 1 },
      units: "lbs",
      sessionId: "session-1",
      achievedAt: at("2026-12-02T18:00:00Z"),
    },
  },
};

const workout = {
  sessionId: "session-2",
  uid: "user-123",
  name: "Push Day",
  workoutType: "strength",
  workoutLocalDate: "2026-12-09",
  workoutLocalDisplayTime: "1:20 PM",
  status: "completed",
  exercises: [
    {
      id: "e1",
      exerciseId: "bench-press",
      name: "Bench Press",
      metricType: "weight_reps",
      units: "lbs",
      sets: [{ id: "s1", weight: 225, reps: 5 }],
    },
  ],
};

beforeEach(() => {
  jest.clearAllMocks();
  mockHasActiveWorkout = false;
  mockHistory.mockReturnValue({ data: [{ ...benchStats.records.bestSet, recordType: "bestSet" }] });
  mockWorkouts.mockReturnValue({ data: { pages: [{ items: [workout] }] }, hasNextPage: false });
});

test("shows an empty state for an exercise that has never been logged", () => {
  mockStats.mockReturnValue({ data: null, isLoading: false });
  mockHistory.mockReturnValue({ data: [] });
  mockWorkouts.mockReturnValue({ data: { pages: [{ items: [] }] }, hasNextPage: false });
  render(<ExerciseDetails />);

  expect(screen.getByText("Bench Press")).toBeTruthy();
  expect(screen.getByText("Weight + Reps")).toBeTruthy();
  expect(screen.getByText("No records yet")).toBeTruthy();
  expect(screen.queryByText("PAST PERFORMANCES")).toBeNull();
});

test("a completion-only activity shows its sessions without promising PRs", () => {
  mockStats.mockReturnValue({
    data: { ...benchStats, name: "Yoga", metricType: "completion", totalSessions: 1, records: {} }, isLoading: false,
  });
  mockHistory.mockReturnValue({ data: [] });
  render(<ExerciseDetails />);

  expect(screen.getByText("Just Complete It")).toBeTruthy();
  expect(screen.getByText("Sessions")).toBeTruthy();
  expect(screen.getByText("PAST PERFORMANCES")).toBeTruthy();
  expect(screen.queryByText("No records yet")).toBeNull();
  expect(screen.queryByText("PRs set")).toBeNull();
});

test("shows each record, charts the first and switches the chart on tap", () => {
  mockStats.mockReturnValue({ data: benchStats, isLoading: false });
  render(<ExerciseDetails />);

  expect(screen.getByText("263")).toBeTruthy();
  expect(screen.getByText("245")).toBeTruthy();
  expect(screen.getByText("14")).toBeTruthy();
  expect(screen.getByText("Best Set progress")).toBeTruthy();

  fireEvent.press(screen.getByLabelText("Max Weight: 245 lbs. Chart Max Weight"));
  expect(screen.getByText("Max Weight progress")).toBeTruthy();
});

test("past performances show a one-line summary and PR tags and open the workout", () => {
  mockStats.mockReturnValue({ data: benchStats, isLoading: false });
  render(<ExerciseDetails />);

  expect(screen.getByText("Top ")).toBeTruthy();
  expect(screen.getByText(" set")).toBeTruthy();
  expect(screen.getByText("1,125 lbs")).toBeTruthy();
  expect(screen.getByText("BEST SET PR")).toBeTruthy();
  fireEvent.press(screen.getByText("Push Day"));
  expect(mockPush).toHaveBeenCalledWith("/(workoutHistoryDetails)/session-2");
});

test("past workouts can't be opened during an active workout", () => {
  mockHasActiveWorkout = true;
  mockStats.mockReturnValue({ data: benchStats, isLoading: false });
  render(<ExerciseDetails />);

  fireEvent.press(screen.getByText("Push Day"));
  expect(mockPush).not.toHaveBeenCalled();
});

test("one or two records share a row; three or more scroll sideways", () => {
  mockStats.mockReturnValue({ data: { ...benchStats, records: { bestSet: benchStats.records.bestSet } }, isLoading: false });
  const { unmount } = render(<ExerciseDetails />);
  expect(screen.queryByTestId("record-scroll")).toBeNull();
  unmount();

  // Pull ups logged both with and without added weight.
  const maxReps = { score: 15, set: { id: "s3", reps: 15 }, units: null, sessionId: "session-3", achievedAt: at("2026-11-20T18:00:00Z") };
  mockStats.mockReturnValue({ data: { ...benchStats, records: { ...benchStats.records, maxReps } }, isLoading: false });
  render(<ExerciseDetails />);
  expect(screen.getByTestId("record-scroll")).toBeTruthy();
  expect(screen.getByText("Max Reps")).toBeTruthy();
});

test("charts volume for weight × reps once there are two workouts", () => {
  mockStats.mockReturnValue({ data: benchStats, isLoading: false });
  const older = {
    ...workout,
    sessionId: "session-1",
    workoutLocalDate: "2026-12-02",
    exercises: [{ ...workout.exercises[0], sets: [{ id: "s2", weight: 200, reps: 5 }] }],
  };
  mockWorkouts.mockReturnValue({ data: { pages: [{ items: [workout, older] }] }, hasNextPage: false });
  render(<ExerciseDetails />);
  expect(screen.getByText("Volume")).toBeTruthy();
  expect(screen.getByText("Weight × reps in your last 2 workouts")).toBeTruthy();
});

test("hides the volume chart with only one workout or for other metrics", () => {
  mockStats.mockReturnValue({ data: benchStats, isLoading: false });
  const { unmount } = render(<ExerciseDetails />);
  expect(screen.queryByText("Volume")).toBeNull();
  unmount();

  const twoWorkouts = [workout, { ...workout, sessionId: "session-1", workoutLocalDate: "2026-12-02" }];
  mockWorkouts.mockReturnValue({ data: { pages: [{ items: twoWorkouts }] }, hasNextPage: false });
  mockStats.mockReturnValue({ data: { ...benchStats, metricType: "reps_only" }, isLoading: false });
  render(<ExerciseDetails />);
  expect(screen.queryByText("Volume")).toBeNull();
});
