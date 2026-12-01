import WorkoutHistoryMonthJumpModal from "@/components/workout/workoutHistory/WorkoutHistoryMonthJumpModal";
import { fireEvent, render, screen } from "@testing-library/react-native";

jest.mock("@react-native-picker/picker", () => {
  const { View, Text } = require("react-native");
  const Picker = ({ children, ...props }: any) => <View {...props}>{children}</View>;
  Picker.Item = function MockPickerItem({ label }: any) { return <Text>{label}</Text>; };
  return { Picker };
});
jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ bottom: 0 }) }));
const defaults = {
  visible: true, months: ["2026-11", "2026-09", "2025-03"], isLoading: false,
  error: null, isJumping: false, pagesLoaded: 0,
  onClose: jest.fn(), onRetry: jest.fn(), onSelectMonth: jest.fn(),
};
beforeEach(() => jest.clearAllMocks());

test("shows separate month/year choices and submits only on Jump", () => {
  render(<WorkoutHistoryMonthJumpModal {...defaults} />);
  expect(screen.getByText("NOVEMBER")).toBeTruthy();
  expect(screen.queryByText("MARCH")).toBeNull();
  fireEvent(screen.getByLabelText("Month"), "valueChange", "2026-09");
  expect(defaults.onSelectMonth).not.toHaveBeenCalled();
  fireEvent.press(screen.getByRole("button", { name: "Jump to Month" }));
  expect(defaults.onSelectMonth).toHaveBeenCalledWith("2026-09");
});

test("changing year selects a valid month from that year", () => {
  render(<WorkoutHistoryMonthJumpModal {...defaults} />);
  fireEvent(screen.getByLabelText("Year"), "valueChange", "2025");
  expect(screen.getByText("MARCH")).toBeTruthy();
  expect(screen.queryByText("NOVEMBER")).toBeNull();
  fireEvent.press(screen.getByRole("button", { name: "Jump to Month" }));
  expect(defaults.onSelectMonth).toHaveBeenCalledWith("2025-03");
});

test("shows progress, prevents duplicate submissions, and allows cancelling", () => {
  render(<WorkoutHistoryMonthJumpModal {...defaults} isJumping pagesLoaded={3} />);
  expect(screen.getByText("Loading older workouts… 3 pages loaded")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Loading workouts…" })).toBeDisabled();
  expect(screen.getByLabelText("Month").props.enabled).toBe(false);
  fireEvent.press(screen.getByRole("button", { name: "Cancel" }));
  expect(defaults.onClose).toHaveBeenCalled();
});

test("handles loading, error retry, and empty histories", () => {
  const view = render(<WorkoutHistoryMonthJumpModal {...defaults} months={[]} isLoading />);
  expect(screen.getByText("Finding your workout months…")).toBeTruthy();
  view.rerender(<WorkoutHistoryMonthJumpModal {...defaults} months={[]} error="Unable to load workout months." />);
  fireEvent.press(screen.getByRole("button", { name: "Try again" }));
  expect(defaults.onRetry).toHaveBeenCalled();
  view.rerender(<WorkoutHistoryMonthJumpModal {...defaults} months={[]} />);
  expect(screen.getByText("No workout months available.")).toBeTruthy();
});
