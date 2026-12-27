import React from "react";
import { act, fireEvent, render } from "@testing-library/react-native";
import { FlatList } from "react-native";
import ViewTemplates from "@/app/(protected)/(tabs)/(workout)/viewTemplates";
import { useWorkoutStore } from "@/stores/workout-store";
import { useUserStore } from "@/stores/user-store";
import { makeExercise } from "../../test-utils/workout-fixtures";
import { resetWorkoutStore } from "../../test-utils/reset-workout-store";

const mockPush = jest.fn();
let mockTemplates: any[] = [];
const mockRefetch = jest.fn();
jest.mock("@/components/workout/TemplateDaysSheet", () => {
  const { Text } = require("react-native");
  return {
    ...jest.requireActual("@/components/workout/TemplateDaysSheet"),
    __esModule: true,
    default: ({ template }: any) => <Text>Setting days for {template.name}</Text>,
  };
});
jest.mock("@/components/ui/DropdownMenu", () => function MockDropdownMenu({ options }: any) {
  const { Text } = require("react-native");
  return options.map(({ text, onSelect }: any) => <Text key={text} onPress={onSelect}>{text}</Text>);
});
jest.mock("expo-router", () => ({ useRouter: () => ({ push: mockPush, dismiss: jest.fn() }) }));
jest.mock("@/hooks/workouts/useUserTemplatesInfinite", () => ({ useUserTemplatesInfinite: () => ({
  data: { pages: [{ items: mockTemplates }] }, isLoading: false, error: null,
  fetchNextPage: jest.fn(), hasNextPage: false, isFetchingNextPage: false, refetch: mockRefetch,
}) }));
jest.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ invalidateQueries: jest.fn() }),
  useMutation: () => ({ mutate: jest.fn(), isPending: false }),
}));
jest.mock("@/lib/utils/date", () => ({ formatFirestoreTimestamp: () => "Dec 5" }));

beforeEach(() => {
  resetWorkoutStore();
  jest.clearAllMocks();
  useUserStore.setState({ user: { uid: "u1" } as any });
});

test("shows superset counts and reopens exercises, notes, and relationships intact", () => {
  const exercises = ["a", "b"].map((id) => makeExercise({ id, supersetId: "pair", units: "kg", notes: "Keep note" }));
  mockTemplates = [{ id: "t1", name: "Paired Workout", exercises, workoutType: "strength", notes: "Workout note" }];
  const view = render(<ViewTemplates />);
  expect(view.getByText("2 exercises · 1 superset")).toBeTruthy();
  fireEvent.press(view.getByText("Paired Workout"));
  expect(useWorkoutStore.getState().initialWorkout).toEqual({ name: "Paired Workout", exercises, workoutType: "strength", notes: "Workout note" });
  expect(mockPush).toHaveBeenCalledWith("/(protected)/(tabs)/(workout)/buildWorkout");
});

test("standalone template summaries keep the existing wording", () => {
  mockTemplates = [{ id: "t1", name: "Regular Workout", workoutType: "strength", exercises: [makeExercise(), makeExercise({ id: "b" })] }];
  const view = render(<ViewTemplates />);
  expect(view.getByText("2 exercises")).toBeTruthy();
  expect(view.queryByText(/superset/)).toBeNull();
});

test("pulling down the list reloads templates", async () => {
  mockTemplates = [{ id: "t1", name: "Agent Workout", workoutType: "strength", exercises: [makeExercise()] }];
  const view = render(<ViewTemplates />);
  const list = view.UNSAFE_getByType(FlatList);
  await act(async () => {
    await list.props.refreshControl.props.onRefresh();
  });
  expect(mockRefetch).toHaveBeenCalledTimes(1);
  expect(view.UNSAFE_getByType(FlatList).props.refreshControl.props.refreshing).toBe(false);
});

test("shows a template's days and opens the day picker for it", () => {
  mockTemplates = [
    { id: "t1", name: "Push Day", exercises: [makeExercise()], weekdays: [1, 4] },
    { id: "t2", name: "Pull Day", exercises: [makeExercise()], weekdays: [] },
  ];
  const view = render(<ViewTemplates />);
  expect(view.getByText("Mon · Thu")).toBeTruthy();

  fireEvent.press(view.getAllByText("Set Days")[1]);
  expect(view.getByText("Setting days for Pull Day")).toBeTruthy();
});

test("lets a long name wrap to two lines and shows the date with the workout type", () => {
  const name = "Monday - Full Body | Dec 28";
  mockTemplates = [{ id: "t1", name, workoutType: "strength", exercises: [makeExercise()] }];
  const view = render(<ViewTemplates />);
  expect(view.getByText(name).props.numberOfLines).toBe(2);
  expect(view.getByText("Strength · Dec 5")).toBeTruthy();
});
