import React from "react";
import { act, fireEvent, render } from "@testing-library/react-native";
import { Keyboard, type KeyboardEvent } from "react-native";
import FloatingWorkoutTimer from "@/components/workout/FloatingWorkoutTimer";
import type { WorkoutTimer } from "@/lib/utils/restTimer";

jest.mock("@expo/vector-icons", () => ({ MaterialIcons: "MaterialIcons", MaterialCommunityIcons: "MaterialCommunityIcons" }));
jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ bottom: 34 }) }));
const timer: WorkoutTimer = { id: "timer", revision: 0, workoutId: "workout", kind: "manual", label: "Manual timer", endsAtMs: 100000, pausedSeconds: 0 };
const callbacks = () => ({ onStart: jest.fn(), onAdjust: jest.fn(), onPause: jest.fn(), onResume: jest.fn(), onStop: jest.fn() });

it("opens manual selection from the idle button", () => {
  const actions = callbacks();
  const view = render(<FloatingWorkoutTimer {...actions} timer={null} remainingSeconds={0} />);
  fireEvent.press(view.getByLabelText("Start workout timer"));
  expect(actions.onStart).toHaveBeenCalledTimes(1);
});

it("expands, adjusts, pauses, resumes and stops without exposing configuration", () => {
  const actions = callbacks();
  const view = render(<FloatingWorkoutTimer {...actions} timer={timer} remainingSeconds={60} />);
  expect(view.getByText("1:00")).toBeTruthy();
  fireEvent.press(view.getByLabelText("Expand workout timer"));
  fireEvent.press(view.getByLabelText("Add 15 seconds"));
  fireEvent.press(view.getByLabelText("Subtract 15 seconds"));
  expect(actions.onAdjust.mock.calls).toEqual([[15], [-15]]);
  fireEvent.press(view.getByLabelText("Pause timer"));
  expect(actions.onPause).toHaveBeenCalledTimes(1);
  view.rerender(<FloatingWorkoutTimer {...actions} timer={{ ...timer, endsAtMs: null, pausedSeconds: 60 }} remainingSeconds={60} />);
  fireEvent.press(view.getByLabelText("Resume timer"));
  expect(actions.onResume).toHaveBeenCalledTimes(1);
  fireEvent.press(view.getByLabelText("Stop timer"));
  expect(actions.onStop).toHaveBeenCalledTimes(1);
});

it("hides during keyboard entry and returns afterward", () => {
  const listeners: Record<string, () => void> = {};
  const spy = jest.spyOn(Keyboard, "addListener").mockImplementation((event, callback) => {
    listeners[event] = () => callback({} as KeyboardEvent);
    return { remove: jest.fn() } as unknown as ReturnType<typeof Keyboard.addListener>;
  });
  const view = render(<FloatingWorkoutTimer {...callbacks()} timer={null} remainingSeconds={0} />);
  act(() => listeners.keyboardDidShow());
  expect(view.queryByLabelText("Start workout timer")).toBeNull();
  act(() => listeners.keyboardDidHide());
  expect(view.getByLabelText("Start workout timer")).toBeTruthy();
  view.unmount();
  spy.mockRestore();
});
