import CurrentWorkoutCard from "@/components/workout/CurrentWorkoutCard";
import type { Exercise } from "@/packages/shared/src";
import { useUserStore } from "@/stores/user-store";
import { useWorkoutStore } from "@/stores/workout-store";
import { fireEvent, render } from "@testing-library/react-native";
import React from "react";
import { resetWorkoutStore } from "../../test-utils/reset-workout-store";
import { makeExercise } from "../../test-utils/workout-fixtures";

jest.unmock("@/components/workout/CurrentWorkoutCard");
jest.unmock("@/components/ui/ThemedButton");
jest.mock("@expo/vector-icons", () => ({
  MaterialIcons: "MaterialIcons", MaterialCommunityIcons: "MaterialCommunityIcons", Entypo: "Entypo",
  FontAwesome5: "FontAwesome5", FontAwesome6: "FontAwesome6", Feather: "Feather",
}));
// Lists the menu's options without having to open it.
jest.mock("@/components/ui/DropdownMenu", () => {
  const { Text } = jest.requireActual("react-native");
  return ({ options }: any) => options.map(({ text, onSelect }: any) => <Text key={text} onPress={onSelect}>{text}</Text>);
});
// Timed sets play sounds, which these tests don't need.
jest.mock("@/services/timer-audio", () => ({}));
jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock("react-native-safe-area-context", () => ({
  ...jest.requireActual("react-native-safe-area-context"),
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 34, left: 0 }),
}));

const lastWorkout = {
  sessionId: "past", workoutLocalDate: "2026-12-19", completedAt: { seconds: 0, nanoseconds: 0 },
  exercises: [makeExercise({
    id: "past", units: "lbs", sets: [{ id: "a", weight: 135, reps: 11 }, { id: "b", weight: 135, reps: 10 }],
  })],
} as any;

/** The card reads its exercise from the store on the real screen. */
const Logger = () => {
  const exercise = useWorkoutStore((state) => state.activeWorkoutDraft!.exercises[0]);
  return (
    <CurrentWorkoutCard exercise={exercise} index={1} lastWorkouts={[lastWorkout]} onDeleteExercise={jest.fn()}
      onChangeMetricType={jest.fn()} onChangeExerciseUnit={jest.fn()} setIsNotesSheetVisible={jest.fn()} scrollToTop={jest.fn()} />
  );
};

const startWorkout = (exercise: Partial<Exercise>) => {
  useWorkoutStore.getState().startWorkout({
    name: "Push", sessionId: "s", uid: "user-1", workoutType: "strength",
    exercises: [makeExercise({ id: "bench", units: "lbs", ...exercise }), makeExercise({ id: "other" })],
  });
  return render(<Logger />);
};
const getExercise = () => useWorkoutStore.getState().activeWorkoutDraft!.exercises[0];
const getReps = () => getExercise().sets.map((set) => set.reps);

beforeEach(() => {
  resetWorkoutStore();
  useUserStore.setState({ user: { uid: "user-1" } as any });
});

test("adding a range keeps the completed set and its progress", () => {
  const view = startWorkout({ sets: [{ id: "1", weight: 135, reps: 15 }, { id: "2", weight: 135, reps: 10 }] });
  fireEvent.press(view.getByText("COMPLETE SET"));
  const progress = useWorkoutStore.getState().workoutProgress;

  fireEvent.press(view.getByText("Rep Range"));
  fireEvent.press(view.getByText("SAVE REP RANGE"));

  expect(view.getByText("Aim for: 8–12 reps")).toBeTruthy();
  expect(getReps()).toEqual([15, 10]);
  expect(useWorkoutStore.getState().workoutProgress).toEqual(progress);
  expect(useWorkoutStore.getState().activeWorkoutDraft!.exercises[1].repRange).toBeUndefined();
});

test("an exercise added mid-workout starts from last time's reps once it has a range", () => {
  const view = startWorkout({ sets: [{ id: "1" }, { id: "2" }, { id: "3" }] });
  fireEvent.press(view.getByText("Rep Range"));
  fireEvent.press(view.getByText("SAVE REP RANGE"));
  expect(getReps()).toEqual([11, 10, undefined]);
  expect(view.getByDisplayValue("8")).toBeTruthy();
});

test("the target line opens the sheet to change and clear the range", () => {
  const view = startWorkout({ repRange: { min: 8, max: 12 }, sets: [{ id: "1" }, { id: "2" }, { id: "3" }] });
  fireEvent.press(view.getByText("COMPLETE SET"));

  fireEvent.press(view.getByLabelText("Aim for 8–12 reps. Edit rep range"));
  fireEvent.press(view.getByLabelText("Aim for 3 to 5 reps"));
  fireEvent.press(view.getByText("SAVE REP RANGE"));
  expect(getExercise().repRange).toEqual({ min: 3, max: 5 });
  expect(getReps()).toEqual([11, 10, undefined]);
  expect(view.getByDisplayValue("3")).toBeTruthy();

  fireEvent.press(view.getByLabelText("Aim for 3–5 reps. Edit rep range"));
  fireEvent.press(view.getByText("CLEAR REP RANGE"));
  expect("repRange" in getExercise()).toBe(false);
  expect(getReps()).toEqual([11, 10, 3]);
});

test("exercises that don't count reps have no range option", () => {
  const view = startWorkout({ metricType: "duration", sets: [{ id: "1" }] });
  expect(view.queryByText("Rep Range")).toBeNull();
});
