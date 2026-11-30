import WorkoutActivityWidget from "@/components/home/WorkoutActivityWidget";
import { Colors } from "@/constants/theme";
import { buildWorkoutActivity } from "@/lib/utils/workoutActivity";
import { fireEvent, render, screen } from "@testing-library/react-native";

let mockState: any;
jest.mock("@/hooks/user/useWorkoutActivity", () => ({ useWorkoutActivity: () => mockState }));
beforeEach(() => {
  mockState = {
    available: true, isPending: false, isError: false, refetch: jest.fn(),
    activity: buildWorkoutActivity("2026-11-30", { "2026-11-03": 2, "2026-11-30": 1 }),
  };
});

test("shows distinct active days, the range, and accessible daily statuses", () => {
  render(<WorkoutActivityWidget />);
  expect(screen.getByText("WORKOUT ACTIVITY")).toBeTruthy();
  expect(screen.getByText("2")).toBeTruthy();
  expect(screen.getByText("November 3 – November 30")).toBeTruthy();
  expect(screen.getByLabelText("Tuesday, November 3, 2026: Trained")).toBeTruthy();
  expect(screen.getByLabelText("Wednesday, November 4, 2026: No workout")).toBeTruthy();
  expect(screen.getAllByLabelText(/2026: (Trained|No workout)/)).toHaveLength(28);
  expect(screen.getByText("30")).toHaveStyle({ color: Colors.background.primary });
  expect(screen.getByLabelText("Monday, November 30, 2026: Trained, Today")).toHaveStyle({ borderColor: Colors.accent.primary });
});

test("outlines today even without a workout", () => {
  mockState.activity = buildWorkoutActivity("2026-11-30", {});
  render(<WorkoutActivityWidget />);
  expect(screen.getByText("0")).toBeTruthy();
  expect(screen.getByLabelText("Monday, November 30, 2026: No workout, Today")).toHaveStyle({ borderColor: Colors.accent.primary });
  expect(screen.getByText("30")).toHaveStyle({ color: Colors.text.secondary });
});

test("does not show zero activity while loading", () => {
  mockState.isPending = true;
  render(<WorkoutActivityWidget />);
  expect(screen.getByLabelText("Loading workout activity")).toBeTruthy();
  expect(screen.queryByText("Active days")).toBeNull();
});

test("offers retry instead of an inaccurate calendar on errors", () => {
  mockState.isError = true;
  render(<WorkoutActivityWidget />);
  expect(screen.queryByText("Active days")).toBeNull();
  fireEvent.press(screen.getByRole("button", { name: "Try again" }));
  expect(mockState.refetch).toHaveBeenCalledTimes(1);
});

test("hides the card without a loaded account", () => {
  mockState.available = false;
  render(<WorkoutActivityWidget />);
  expect(screen.queryByText("WORKOUT ACTIVITY")).toBeNull();
});
