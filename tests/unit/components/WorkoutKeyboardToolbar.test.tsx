import WorkoutKeyboardToolbar from "@/components/workout/WorkoutKeyboardToolbar";
import { fireEvent, render } from "@testing-library/react-native";
import { KeyboardController } from "react-native-keyboard-controller";
import { StyleSheet } from "react-native";

let mockIsFocused = true;
jest.mock("expo-router/react-navigation", () => ({ useIsFocused: () => mockIsFocused }));

beforeEach(() => {
  mockIsFocused = true;
  jest.clearAllMocks();
});

test("Done dismisses the keyboard through keyboard-controller", () => {
  const view = render(<WorkoutKeyboardToolbar />);
  fireEvent.press(view.getByRole("button", { name: "Dismiss keyboard" }));
  expect(KeyboardController.dismiss).toHaveBeenCalledTimes(1);
});

test("an inactive workout screen does not leave a duplicate toolbar", () => {
  const view = render(<WorkoutKeyboardToolbar />);
  mockIsFocused = false;
  view.rerender(<WorkoutKeyboardToolbar />);
  expect(view.queryByRole("button", { name: "Dismiss keyboard" })).toBeNull();
  expect(KeyboardController.dismiss).not.toHaveBeenCalled();
});

test("floats only the button and moves it below the screen when the keyboard closes", () => {
  const view = render(<WorkoutKeyboardToolbar bottomOffset={70} />);
  const floating = view.getByTestId("workout-keyboard-floating-button");
  const style = StyleSheet.flatten(floating.props.style);
  expect(style.backgroundColor).toBe("transparent");
  expect(style.left).toBeUndefined();
  expect(style.right).toBe(16);
  expect(floating.props.offset.opened).toBe(62);
  // Also clear the tab bar, so the closed button is below the physical screen.
  expect(floating.props.offset.closed).toBeGreaterThan(70 + style.height);
});
