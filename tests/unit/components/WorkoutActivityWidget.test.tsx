import WorkoutActivityWidget from "@/components/home/WorkoutActivityWidget";
import { Colors } from "@/constants/theme";
import { buildWorkoutActivity } from "@/lib/utils/workoutActivity";
import { getWorkoutsByDate } from "@/services/workout-service";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { Alert } from "react-native";

let mockState: any;
let mockLeaveScreen: () => void;
const mockPush = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => ({ push: mockPush }),
  useFocusEffect: (effect: () => () => void) => { mockLeaveScreen = effect(); },
}));
jest.mock("@/services/workout-service", () => ({ getWorkoutsByDate: jest.fn() }));
jest.mock("@/stores/user-store", () => ({
  useUserStore: (selector: (state: any) => unknown) => selector({ user: { uid: "alice" } }),
}));
jest.mock("@/hooks/user/useWorkoutActivity", () => ({ useWorkoutActivity: () => mockState }));
beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(Alert, "alert").mockImplementation(() => {});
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

describe("tapping a day", () => {
  const workout = (sessionId: string, name: string, exerciseCount = 1) => ({
    sessionId, name, workoutType: "strength", workoutLocalDate: "2026-11-03",
    workoutLocalDisplayTime: "9:00 AM", workoutTimezone: "America/New_York", duration: 60, exercises: Array(exerciseCount).fill({}),
  }) as any;
  const trainedDay = () => screen.getByLabelText("Tuesday, November 3, 2026: Trained");
  const tapTrainedDay = () => act(async () => { fireEvent.press(trainedDay()); });

  test("opens the workout directly when the day had one", async () => {
    jest.mocked(getWorkoutsByDate).mockResolvedValue([workout("push", "Push Day")]);
    render(<WorkoutActivityWidget />);
    await tapTrainedDay();
    expect(getWorkoutsByDate).toHaveBeenCalledWith("alice", "2026-11-03");
    expect(mockPush).toHaveBeenCalledWith("/(protected)/(workoutHistoryDetails)/push");
    expect(screen.queryByText("Tuesday, November 3")).toBeNull();
  });

  test("lists the workouts when the day had several, then opens the chosen one", async () => {
    jest.mocked(getWorkoutsByDate).mockResolvedValue([workout("push", "Push Day", 2), workout("run", "Easy Run")]);
    render(<WorkoutActivityWidget />);
    await tapTrainedDay();
    expect(screen.getByText("Tuesday, November 3")).toBeTruthy();
    expect(screen.getByText("Push Day")).toBeTruthy();
    expect(screen.getByText(/2 exercises$/)).toBeTruthy();
    expect(screen.getByText(/1 exercise$/)).toBeTruthy();
    expect(mockPush).not.toHaveBeenCalled();
    fireEvent.press(screen.getByText("Easy Run"));
    expect(mockPush).toHaveBeenCalledWith("/(protected)/(workoutHistoryDetails)/run");
    expect(screen.queryByText("Tuesday, November 3")).toBeNull();
  });

  test("does nothing on a day without a workout", () => {
    render(<WorkoutActivityWidget />);
    fireEvent.press(screen.getByLabelText("Wednesday, November 4, 2026: No workout"));
    expect(getWorkoutsByDate).not.toHaveBeenCalled();
  });

  test.each([
    ["fails", () => Promise.reject(new Error("offline"))],
    ["finds nothing", () => Promise.resolve([])],
  ])("explains when the lookup %s, and allows another try", async (_case, lookup) => {
    jest.mocked(getWorkoutsByDate).mockImplementationOnce(lookup);
    render(<WorkoutActivityWidget />);
    await tapTrainedDay();
    expect(Alert.alert).toHaveBeenCalledWith("Unable to load workouts", expect.any(String));
    expect(mockPush).not.toHaveBeenCalled();
    jest.mocked(getWorkoutsByDate).mockResolvedValueOnce([workout("push", "Push Day")]);
    await tapTrainedDay();
    expect(mockPush).toHaveBeenCalledTimes(1);
  });

  test("ignores other taps while a day loads", async () => {
    let finish!: (workouts: any[]) => void;
    jest.mocked(getWorkoutsByDate).mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    render(<WorkoutActivityWidget />);
    await tapTrainedDay();
    expect(trainedDay()).toHaveProp("accessibilityState", expect.objectContaining({ busy: true }));
    fireEvent.press(screen.getByLabelText("Monday, November 30, 2026: Trained, Today"));
    expect(getWorkoutsByDate).toHaveBeenCalledTimes(1);
    await act(async () => finish([workout("push", "Push Day")]));
    expect(mockPush).toHaveBeenCalledTimes(1);
  });

  test("opens nothing if the user leaves before the day loads", async () => {
    let finish!: (workouts: any[]) => void;
    jest.mocked(getWorkoutsByDate).mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    render(<WorkoutActivityWidget />);
    await tapTrainedDay();
    act(() => mockLeaveScreen());
    await act(async () => finish([workout("push", "Push Day")]));
    expect(mockPush).not.toHaveBeenCalled();
  });
});
