import BuildExerciseItem from "@/components/workout/BuildExerciseItem";
import CurrentWorkoutCard from "@/components/workout/CurrentWorkoutCard";
import { useUserStore } from "@/stores/user-store";
import { useWorkoutStore } from "@/stores/workout-store";
import { fireEvent, render } from "@testing-library/react-native";
import React from "react";
import { resetWorkoutStore } from "../../test-utils/reset-workout-store";
import { makeExercise } from "../../test-utils/workout-fixtures";

jest.unmock("@/components/workout/CurrentWorkoutCard");
jest.unmock("@/components/workout/BuildExerciseItem");
jest.unmock("@/components/ui/ThemedButton");
jest.mock("@expo/vector-icons", () => ({
  MaterialIcons: "MaterialIcons", MaterialCommunityIcons: "MaterialCommunityIcons", Entypo: "Entypo",
  FontAwesome5: "FontAwesome5", FontAwesome6: "FontAwesome6", Feather: "Feather",
}));
// Timed sets play sounds, which these tests don't need.
jest.mock("@/services/timer-audio", () => ({}));
jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock("react-native-safe-area-context", () => ({
  ...jest.requireActual("react-native-safe-area-context"),
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 34, left: 0 }),
}));

const bench = makeExercise({
  id: "bench", units: "lbs", repRange: { min: 8, max: 12 },
  sets: [{ id: "1", weight: 135, reps: 8 }, { id: "2", reps: 8 }, { id: "3", reps: 8 }],
});
const lastWorkout = {
  sessionId: "past", workoutLocalDate: "2026-12-19", completedAt: { seconds: 0, nanoseconds: 0 },
  exercises: [makeExercise({ id: "past", units: "lbs", sets: [{ id: "a", weight: 135, reps: 11 }, { id: "b", weight: 135, reps: 10 }] })],
} as any;

/** The card reads its exercise from the store on the real screen. */
const Logger = ({ lastWorkouts }: { lastWorkouts?: any[] }) => {
  const exercise = useWorkoutStore((state) => state.activeWorkoutDraft!.exercises[0]);
  return (
    <CurrentWorkoutCard exercise={exercise} index={1} lastWorkouts={lastWorkouts} onDeleteExercise={jest.fn()}
      onChangeMetricType={jest.fn()} onChangeExerciseUnit={jest.fn()} setIsNotesSheetVisible={jest.fn()} scrollToTop={jest.fn()} />
  );
};
const getSets = () => useWorkoutStore.getState().activeWorkoutDraft!.exercises[0].sets;

afterEach(() => jest.useRealTimers());

describe("logging", () => {
  beforeEach(() => {
    resetWorkoutStore();
    useUserStore.setState({ user: { uid: "user-1" } as any });
    useWorkoutStore.getState().startWorkout({
      name: "Push", sessionId: "s", uid: "user-1", exercises: [bench], workoutType: "strength",
    });
  });

  test("starts from last time's reps, then the low end of the range", () => {
    const view = render(<Logger lastWorkouts={[lastWorkout]} />);
    expect(view.getByText("Aim for: 8–12 reps")).toBeTruthy();
    expect(getSets().map((set) => set.reps)).toEqual([11, 10, undefined]);
    for (const reps of ["11", "10", "8"]) expect(view.getByDisplayValue(reps)).toBeTruthy();
    expect(getSets().map((set) => set.id)).toEqual(["1", "2", "3"]);
  });

  test("history that loads late keeps typed and completed reps", () => {
    const view = render(<Logger />);
    fireEvent.press(view.getByText("COMPLETE SET"));
    expect(getSets()[0].reps).toBe(8);
    fireEvent.changeText(view.getAllByDisplayValue("8")[1], "9");
    view.rerender(<Logger lastWorkouts={[lastWorkout]} />);
    expect(getSets().map((set) => set.reps)).toEqual([8, 9, undefined]);
  });
});

test("the builder shows the range on each set and opens its sheet", () => {
  const onChangeRepRange = jest.fn();
  const view = render(
    <BuildExerciseItem exercise={bench} onAddSet={jest.fn()} onDeleteSet={jest.fn()} onEditSet={jest.fn()}
      onChangeRepRange={onChangeRepRange} />,
  );
  const ranges = view.getAllByLabelText("Rep range, 8 to 12");
  expect(ranges).toHaveLength(3);
  expect(view.queryByDisplayValue("8")).toBeNull();
  fireEvent.press(ranges[0]);
  fireEvent.press(view.getByLabelText("Aim for 3 to 5 reps"));
  fireEvent.press(view.getByText("SAVE REP RANGE"));
  expect(onChangeRepRange).toHaveBeenCalledWith("bench", { min: 3, max: 5 });
});

test("in the builder, last time's result fills in only the weight", () => {
  jest.useFakeTimers({ now: new Date(2026, 11, 20, 12) });
  const exercise = { ...bench, sets: [{ id: "1", weight: 130, reps: 8 }, { id: "2", weight: 135, reps: 8 }] };
  const onEditSet = jest.fn();
  const view = render(
    <BuildExerciseItem exercise={exercise} lastWorkouts={[lastWorkout]} onAddSet={jest.fn()} onDeleteSet={jest.fn()} onEditSet={onEditSet} />,
  );
  fireEvent.press(view.getByLabelText("Previous, Dec 19: 135 lbs × 11"));
  expect(onEditSet).toHaveBeenCalledWith("bench", "1", { id: "1", weight: 135, reps: 8 });
  // Set 2 already has last time's weight, so there is nothing to use.
  expect(view.getByLabelText("Previous, Dec 19: 135 lbs × 10").props.accessibilityHint).toBeUndefined();
});
