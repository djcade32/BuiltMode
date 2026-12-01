import ViewHistory from "@/app/(protected)/(tabs)/(workout)/(viewHistory)/[id]";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import React from "react";
import { SectionList } from "react-native";

const mockPush = jest.fn();
const mockBack = jest.fn();
const mockUseUserWorkoutsInfinite = jest.fn();
const mockJumpToMonth = jest.fn();
const mockCancelJump = jest.fn();
jest.mock("@/hooks/workouts/useWorkoutHistoryMonthJump", () => ({
  useWorkoutHistoryMonthJump: () => ({
    monthsQuery: { data: ["2024-05", "2024-04", "2023-01"], isPending: false, isError: false },
    jumpToMonth: mockJumpToMonth, cancel: mockCancelJump, isJumping: false, pagesLoaded: 0, jumpError: null,
  }),
}));

jest.mock("expo-router", () => ({
  useRouter: () => ({
    push: mockPush,
    back: mockBack,
  }),
  useLocalSearchParams: () => ({
    id: "user-123",
  }),
}));

jest.mock("@/hooks/workouts/useUserWorkoutsInfinite", () => ({
  useUserWorkoutsInfinite: (...args: any[]) => mockUseUserWorkoutsInfinite(...args),
}));

jest.mock("@/stores/user-store", () => ({
  useUserStore: () => ({
    user: { uid: "user-123" },
  }),
}));

jest.mock("@/components/themed-text", () => {
  const React = require("react");
  const { Text } = require("react-native");
  return {
    ThemedText: ({ children, ...props }: any) => <Text {...props}>{children}</Text>,
  };
});

jest.mock("@/components/ui/Input", () => {
  const React = require("react");
  const { TextInput } = require("react-native");

  return function MockInput({ value, onChangeText, placeholder }: any) { return (
    <TextInput value={value} onChangeText={onChangeText} placeholder={placeholder} />
  ); };
});

jest.mock("@/components/workout/workoutHistory/WorkoutHistorySectionHeader", () => {
  const React = require("react");
  const { Text } = require("react-native");

  return function MockHeader({ title }: any) { return <Text>{title}</Text>; };
});

jest.mock("@/components/workout/workoutHistory/WorkoutHistoryCard", () => {
  const React = require("react");
  const { TouchableOpacity, Text, View } = require("react-native");

  return function MockCard({ workout, onPress }: any) { return (
    <TouchableOpacity onPress={() => onPress(workout)}>
      <View>
        <Text>{workout.name || `${workout.workoutType} Workout`}</Text>
      </View>
    </TouchableOpacity>
  ); };
});

jest.mock("@/components/workout/workoutHistory/WorkoutHistoryMonthJumpModal", () => {
  const React = require("react");
  const { View, Text } = require("react-native");

  return function MockMonthPicker({ visible, months, onSelectMonth, onClose }: any) { return (
    visible ? (
      <View>
        <Text>Jump to Month Modal</Text><Text onPress={onClose}>Close picker</Text>
        {months.map((month: string) => (
          <Text key={month} onPress={() => onSelectMonth(month)}>{month}</Text>
        ))}
      </View>
    ) : null); };
});

const buildWorkout = ({
  sessionId,
  name,
  workoutType,
  completedAtSeconds,
}: {
  sessionId: string;
  name: string;
  workoutType: string;
  completedAtSeconds: number;
}) => ({
  sessionId,
  name,
  workoutType,
  completedAt: {
    seconds: completedAtSeconds,
    nanoseconds: 0,
  },
});

describe("ViewHistory", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("renders loading state", () => {
    mockUseUserWorkoutsInfinite.mockReturnValue({
      data: undefined,
      error: null,
      isLoading: true,
      fetchNextPage: jest.fn(),
      hasNextPage: false,
      isFetchingNextPage: false,
    });

    render(<ViewHistory />);

    expect(screen.getByText("WORKOUT HISTORY")).toBeTruthy();
  });

  it("renders error state", () => {
    mockUseUserWorkoutsInfinite.mockReturnValue({
      data: undefined,
      error: new Error("Failed"),
      isLoading: false,
      fetchNextPage: jest.fn(),
      hasNextPage: false,
      isFetchingNextPage: false,
    });

    render(<ViewHistory />);

    expect(screen.getByText("Something went wrong loading workouts.")).toBeTruthy();
  });

  it("renders empty state when no workouts exist", () => {
    mockUseUserWorkoutsInfinite.mockReturnValue({
      data: {
        pages: [{ items: [] }],
      },
      error: null,
      isLoading: false,
      fetchNextPage: jest.fn(),
      hasNextPage: false,
      isFetchingNextPage: false,
    });

    render(<ViewHistory />);

    expect(screen.getByText("No workouts found.")).toBeTruthy();
  });

  it("renders workout history cards", () => {
    mockUseUserWorkoutsInfinite.mockReturnValue({
      data: {
        pages: [
          {
            items: [
              buildWorkout({
                sessionId: "session-1",
                name: "Push Day",
                workoutType: "strength",
                completedAtSeconds: 1714521600,
              }),
              buildWorkout({
                sessionId: "session-2",
                name: "Morning Run",
                workoutType: "cardio",
                completedAtSeconds: 1711929600,
              }),
            ],
          },
        ],
      },
      error: null,
      isLoading: false,
      fetchNextPage: jest.fn(),
      hasNextPage: false,
      isFetchingNextPage: false,
    });

    render(<ViewHistory />);

    expect(screen.getByText("Push Day")).toBeTruthy();
    expect(screen.getByText("Morning Run")).toBeTruthy();
  });

  it("filters workouts based on search query", () => {
    mockUseUserWorkoutsInfinite.mockReturnValue({
      data: {
        pages: [
          {
            items: [
              buildWorkout({
                sessionId: "session-1",
                name: "Push Day",
                workoutType: "strength",
                completedAtSeconds: 1714521600,
              }),
              buildWorkout({
                sessionId: "session-2",
                name: "Morning Run",
                workoutType: "cardio",
                completedAtSeconds: 1711929600,
              }),
            ],
          },
        ],
      },
      error: null,
      isLoading: false,
      fetchNextPage: jest.fn(),
      hasNextPage: false,
      isFetchingNextPage: false,
    });

    render(<ViewHistory />);

    fireEvent.changeText(screen.getByPlaceholderText("Search workouts"), "push");

    expect(screen.getByText("Push Day")).toBeTruthy();
    expect(screen.queryByText("Morning Run")).toBeNull();
  });

  it("navigates to workout details when a workout card is pressed", () => {
    mockUseUserWorkoutsInfinite.mockReturnValue({
      data: {
        pages: [
          {
            items: [
              buildWorkout({
                sessionId: "session-123",
                name: "Push Day",
                workoutType: "strength",
                completedAtSeconds: 1714521600,
              }),
            ],
          },
        ],
      },
      error: null,
      isLoading: false,
      fetchNextPage: jest.fn(),
      hasNextPage: false,
      isFetchingNextPage: false,
    });

    render(<ViewHistory />);

    fireEvent.press(screen.getByText("Push Day"));

    expect(mockPush).toHaveBeenCalledWith("/(workoutHistoryDetails)/session-123");
  });

  it("opens month jump modal when jump to month is pressed", () => {
    mockUseUserWorkoutsInfinite.mockReturnValue({
      data: {
        pages: [
          {
            items: [
              buildWorkout({
                sessionId: "session-1",
                name: "Push Day",
                workoutType: "strength",
                completedAtSeconds: 1714521600,
              }),
            ],
          },
        ],
      },
      error: null,
      isLoading: false,
      fetchNextPage: jest.fn(),
      hasNextPage: false,
      isFetchingNextPage: false,
    });

    render(<ViewHistory />);

    fireEvent.press(screen.getByText("Jump to Month"));

    expect(screen.getByText("Jump to Month Modal")).toBeTruthy();
  });

  it("opens the picker independently of the loaded sections", () => {
    mockUseUserWorkoutsInfinite.mockReturnValue({
      data: {
        pages: [{ items: [] }],
      },
      error: null,
      isLoading: false,
      fetchNextPage: jest.fn(),
      hasNextPage: false,
      isFetchingNextPage: false,
    });

    render(<ViewHistory />);

    fireEvent.press(screen.getByText("Jump to Month"));

    expect(screen.getByText("Jump to Month Modal")).toBeTruthy();
    expect(screen.getByText("2023-01")).toBeTruthy();
  });
});


test("clears search and scrolls to the target after loading an older month", async () => {
  const newest = buildWorkout({ sessionId: "new", name: "Push", workoutType: "strength", completedAtSeconds: new Date(2024, 4, 15).getTime() / 1000 });
  const older = buildWorkout({ sessionId: "old", name: "Legs", workoutType: "strength", completedAtSeconds: new Date(2023, 0, 15).getTime() / 1000 });
  let items = [newest];
  mockUseUserWorkoutsInfinite.mockImplementation(() => ({ data: { pages: [{ items }] }, isLoading: false }));
  mockJumpToMonth.mockImplementation(async () => { items = [newest, older]; return true; });
  const scroll = jest.spyOn(SectionList.prototype, "scrollToLocation").mockImplementation(() => {});
  const view = render(<ViewHistory />);
  fireEvent.changeText(screen.getByPlaceholderText("Search workouts"), "push");
  fireEvent.press(screen.getByText("Jump to Month"));
  await act(async () => fireEvent.press(screen.getByText("2023-01")));
  expect(mockJumpToMonth).toHaveBeenCalledWith("2023-01");
  expect(screen.getByPlaceholderText("Search workouts").props.value).toBe("");
  await waitFor(() => expect(scroll).toHaveBeenCalledWith(expect.objectContaining({ sectionIndex: 1, itemIndex: 0 })));
  const list = view.UNSAFE_getByType(SectionList);
  const move = jest.fn();
  const responder = jest.spyOn(SectionList.prototype, "getScrollResponder").mockReturnValue({ scrollTo: move } as any);
  act(() => list.props.onScrollToIndexFailed({ index: 3, averageItemLength: 100 }));
  expect(move).toHaveBeenCalledWith({ y: 300, animated: false });
  await waitFor(() => expect(scroll).toHaveBeenCalledTimes(2));
  view.unmount();
  responder.mockRestore();
  scroll.mockRestore();
});

test("a failed or cancelled jump leaves the sheet open and does not scroll", async () => {
  mockUseUserWorkoutsInfinite.mockReturnValue({ data: { pages: [{ items: [] }] }, isLoading: false });
  mockJumpToMonth.mockResolvedValue(false);
  const scroll = jest.spyOn(SectionList.prototype, "scrollToLocation").mockImplementation(() => {});
  render(<ViewHistory />);
  fireEvent.press(screen.getByText("Jump to Month"));
  await act(async () => fireEvent.press(screen.getByText("2023-01")));
  expect(screen.getByText("Jump to Month Modal")).toBeTruthy();
  expect(scroll).not.toHaveBeenCalled();
  fireEvent.press(screen.getByText("Close picker"));
  expect(mockCancelJump).toHaveBeenCalled();
  scroll.mockRestore();
});
