jest.mock("@/components/profile/MilestoneHistorySection", () => function MockMilestoneHistory() {
  const { Text } = require("react-native");
  return <Text>Milestone history section</Text>;
});
jest.mock("@/components/profile/PersonalRecordsSection", () => function MockPersonalRecords() {
  const { Text } = require("react-native");
  return <Text>Personal records section</Text>;
});
import Profile from "@/app/(protected)/(tabs)/(profile)/profile";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { Alert, Share } from "react-native";

let mockUser: { uid: string; username: string } | null;
const mockRouter = { push: jest.fn() };
jest.mock("expo-router", () => ({ useRouter: () => mockRouter }));
jest.mock("@/stores/user-store", () => ({ useUserStore: () => ({ user: mockUser }) }));
jest.mock("@/services/user-service", () => ({ fetchUserStats: jest.fn() }));
jest.mock("@/hooks/useQuery", () => ({ useQuery: () => ({ data: null, isLoading: false }) }));
jest.mock("@/hooks/user/useCurrentWeekAggregate", () => ({
  useCurrentWeekAggregate: () => ({ data: null, isLoading: false }),
}));
jest.mock("@/hooks/workouts/useUserWorkoutsInfinite", () => ({
  useUserWorkoutsInfinite: () => ({ data: null, isLoading: false }),
}));
jest.mock("@/components/profile/AccountabilitySummaryWidget", () => () => null);
jest.mock("@/components/profile/ThisWeekWidget", () => () => null);
jest.mock("@/components/home/WorkoutActivityWidget", () => function MockWorkoutActivityWidget() {
  const { Text } = require("react-native");
  return <Text>Workout activity widget</Text>;
});
jest.mock("@/components/ui/Avatar", () => () => null);
jest.mock("@/components/workout/workoutHistory/WorkoutHistoryCard", () => () => null);

beforeEach(() => {
  mockUser = { uid: "sender-123", username: "sender" };
  jest.spyOn(Share, "share").mockResolvedValue({ action: Share.sharedAction });
  jest.spyOn(Alert, "alert").mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

test("includes workout activity on the profile", () => {
  render(<Profile />);
  expect(screen.getByText("Workout activity widget")).toBeTruthy();
  expect(screen.getByText("Milestone history section")).toBeTruthy();
  expect(screen.getByText("Personal records section")).toBeTruthy();
});

test("shares an invitation using the current account ID rather than its username", async () => {
  render(<Profile />);
  fireEvent.press(screen.getByRole("button", { name: "Share profile" }));
  await waitFor(() =>
    expect(Share.share).toHaveBeenCalledWith(
      {
        message:
          "Invite me to your training circle on BuiltMode!\nhttps://links.getbuiltmode.com/invite/sender-123",
      },
      expect.objectContaining({ dialogTitle: "Share profile" }),
    ),
  );
  await waitFor(() => expect(screen.getByRole("button", { name: "Share profile" })).toBeEnabled());
});

test.each([null, { uid: "", username: "sender" }, { uid: "../invalid", username: "sender" }])(
  "does not share unavailable or invalid account data: %p",
  (user) => {
    mockUser = user;
    render(<Profile />);
    const button = screen.getByRole("button", { name: "Share profile" });
    expect(button).toBeDisabled();
    fireEvent.press(button);
    expect(Share.share).not.toHaveBeenCalled();
  },
);

test("dismissing the sheet is quiet and allows sharing again", async () => {
  jest.mocked(Share.share).mockResolvedValue({ action: Share.dismissedAction });
  render(<Profile />);
  fireEvent.press(screen.getByRole("button", { name: "Share profile" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "Share profile" })).toBeEnabled());
  expect(Alert.alert).not.toHaveBeenCalled();
  fireEvent.press(screen.getByRole("button", { name: "Share profile" }));
  await waitFor(() => expect(Share.share).toHaveBeenCalledTimes(2));
  await waitFor(() => expect(screen.getByRole("button", { name: "Share profile" })).toBeEnabled());
});

test("shows an error and allows retry when sharing fails", async () => {
  jest.mocked(Share.share).mockRejectedValueOnce(new Error("unavailable"));
  render(<Profile />);
  fireEvent.press(screen.getByRole("button", { name: "Share profile" }));
  await waitFor(() =>
    expect(Alert.alert).toHaveBeenCalledWith(
      "Unable to share profile",
      "We couldn’t open sharing. Please try again.",
    ),
  );
  expect(screen.getByRole("button", { name: "Share profile" })).toBeEnabled();
  fireEvent.press(screen.getByRole("button", { name: "Share profile" }));
  await waitFor(() => expect(Share.share).toHaveBeenCalledTimes(2));
  await waitFor(() => expect(screen.getByRole("button", { name: "Share profile" })).toBeEnabled());
});

test("does not open another sheet while sharing is in progress", async () => {
  let finish!: (result: Awaited<ReturnType<typeof Share.share>>) => void;
  jest.mocked(Share.share).mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  render(<Profile />);
  const button = screen.getByRole("button", { name: "Share profile" });
  fireEvent.press(button);
  fireEvent.press(button);
  expect(Share.share).toHaveBeenCalledTimes(1);
  expect(button).toBeDisabled();
  await act(async () => finish({ action: Share.dismissedAction }));
  expect(button).toBeEnabled();
});
