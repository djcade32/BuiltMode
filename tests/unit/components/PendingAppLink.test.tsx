import PendingAppLink from "@/components/system/PendingAppLink";
import ReceiveInvitation from "@/app/invite/[uid]";
import { usePendingAppLinkStore as store } from "@/stores/pending-app-link-store";
import ReceiveSharedWorkout from "@/app/workout/[sessionId]";
import { getSharedWorkout } from "@/services/workout-service";
import { act, render, waitFor } from "@testing-library/react-native";
import { Alert } from "react-native";

const mockRouter = { replace: jest.fn(), push: jest.fn() };
const mockSetInitialWorkout = jest.fn();
let mockAuth: any;
let mockProfile: any;
let mockDraft: any;
let mockSegments: string[];
let mockParams: any;
jest.mock("expo-router", () => ({ Stack: { Screen: () => null }, useRouter: () => mockRouter, useSegments: () => mockSegments, useLocalSearchParams: () => mockParams }));
jest.mock("@/services/workout-service", () => ({ getSharedWorkout: jest.fn() }));
jest.mock("react-native-toast-message", () => ({ show: jest.fn() }));
jest.mock("@/stores/auth-store", () => ({ useAuthStore: Object.assign(() => mockAuth, { getState: () => mockAuth }) }));
jest.mock("@/stores/user-store", () => ({ useUserStore: () => mockProfile }));
jest.mock("@/stores/workout-store", () => {
  const getState = () => ({ activeWorkoutDraft: mockDraft, setInitialWorkout: mockSetInitialWorkout });
  return { useWorkoutStore: Object.assign(getState, { getState }) };
});

beforeEach(() => {
  jest.clearAllMocks();
  mockAuth = { isHydrated: true, isAuthenticated: true, user: { uid: "recipient" } };
  mockProfile = { isUserHydrated: true, user: { uid: "recipient" } };
  mockDraft = null;
  mockSegments = ["(protected)", "(tabs)"];
  mockParams = { uid: "sender" };
  store.setState({ pending: null, isHydrated: true });
  store.getState().receive({ type: "friend-invitation", uid: "sender" }, null);
});

test("opens the saved destination once and retains it until the destination acknowledges it", () => {
  const view = render(<PendingAppLink />);
  view.rerender(<PendingAppLink />);
  expect(mockRouter.replace).toHaveBeenCalledTimes(1);
  expect(mockRouter.replace).toHaveBeenCalledWith({ pathname: "/(protected)/(tabs)/(feed)/findFriends", params: { inviteUid: "sender" } });
  expect(store.getState().pending).not.toBeNull();
});
test("waits through sign-in and onboarding", () => {
  mockAuth.isAuthenticated = false;
  const view = render(<PendingAppLink />);
  expect(mockRouter.replace).not.toHaveBeenCalled();
  mockAuth.isAuthenticated = true;
  mockProfile.user = null;
  view.rerender(<PendingAppLink />);
  expect(mockRouter.replace).not.toHaveBeenCalled();
  mockProfile.user = { uid: "recipient" };
  mockSegments = ["(protected)", "(onboarding)"];
  view.rerender(<PendingAppLink />);
  expect(mockRouter.replace).not.toHaveBeenCalled();
  mockSegments = ["(protected)", "(tabs)"];
  view.rerender(<PendingAppLink />);
  expect(mockRouter.replace).toHaveBeenCalledTimes(1);
});
test.each(["active", "finishing"])("defers during a %s workout", (status) => {
  mockDraft = { status };
  const view = render(<PendingAppLink />);
  expect(mockRouter.replace).not.toHaveBeenCalled();
  mockDraft = null;
  view.rerender(<PendingAppLink />);
  expect(mockRouter.replace).toHaveBeenCalledTimes(1);
});
test("does not transfer a signed-in user's pending invitation to another account", () => {
  store.getState().receive({ type: "friend-invitation", uid: "sender" }, "other-recipient");
  render(<PendingAppLink />);
  expect(mockRouter.replace).not.toHaveBeenCalled();
  expect(store.getState().pending).toBeNull();
});
test("waits for hydration", () => {
  store.setState({ isHydrated: false });
  render(<PendingAppLink />);
  expect(mockRouter.replace).not.toHaveBeenCalled();
  act(() => store.setState({ isHydrated: true }));
  expect(mockRouter.replace).toHaveBeenCalledTimes(1);
});
test("entry route saves an invitation before redirecting a signed-out user", () => {
  mockAuth.isAuthenticated = false;
  mockAuth.user = null;
  render(<ReceiveInvitation />);
  expect(store.getState().pending).toMatchObject({ destination: { uid: "sender" }, ownerUid: null });
  expect(mockRouter.replace).toHaveBeenCalledWith("/");
});
test("invalid entry routes never replace a saved invitation", () => {
  mockParams = { uid: ["sender", "other"] };
  const pending = store.getState().pending;
  render(<ReceiveInvitation />);
  expect(store.getState().pending).toBe(pending);
  expect(mockRouter.replace).not.toHaveBeenCalled();
});

describe("shared workouts", () => {
  const workout = { name: "Push Day", workoutType: "strength" as const, exercises: [] };
  beforeEach(() => {
    store.getState().receive({ type: "shared-workout", sessionId: "session-1" }, "recipient");
    jest.mocked(getSharedWorkout).mockReset().mockResolvedValue(workout);
  });

  test("loads the workout into the builder once", async () => {
    const view = render(<PendingAppLink />);
    view.rerender(<PendingAppLink />);
    await waitFor(() => expect(mockRouter.push).toHaveBeenCalledWith(
      "/(protected)/(tabs)/(workout)/buildWorkout", { withAnchor: true }));
    expect(getSharedWorkout).toHaveBeenCalledTimes(1);
    expect(getSharedWorkout).toHaveBeenCalledWith("session-1");
    expect(mockSetInitialWorkout).toHaveBeenCalledWith(workout);
    expect(store.getState().pending).toBeNull();
  });
  test("waits when a workout starts while the link loads", async () => {
    let resolve!: (value: typeof workout) => void;
    jest.mocked(getSharedWorkout).mockReturnValueOnce(new Promise((done) => { resolve = done; }));
    const view = render(<PendingAppLink />);
    mockDraft = { status: "active" };
    view.rerender(<PendingAppLink />);
    await act(async () => resolve(workout));
    expect(mockSetInitialWorkout).not.toHaveBeenCalled();
    mockDraft = null;
    view.rerender(<PendingAppLink />);
    await waitFor(() => expect(mockRouter.push).toHaveBeenCalledTimes(1));
  });
  test("ignores a workout that loads after a newer link was tapped", async () => {
    let resolve!: (value: typeof workout) => void;
    jest.mocked(getSharedWorkout).mockReturnValueOnce(new Promise((done) => { resolve = done; }));
    render(<PendingAppLink />);
    act(() => store.getState().receive({ type: "friend-invitation", uid: "sender" }, "recipient"));
    await act(async () => resolve(workout));
    expect(mockRouter.push).not.toHaveBeenCalled();
    expect(store.getState().pending?.destination.type).toBe("friend-invitation");
  });
  test("drops a link whose workout is unavailable", async () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    jest.mocked(getSharedWorkout).mockRejectedValue({ code: "functions/not-found" });
    render(<PendingAppLink />);
    await waitFor(() => expect(alert).toHaveBeenCalledWith("Workout unavailable", expect.any(String)));
    expect(store.getState().pending).toBeNull();
    expect(mockRouter.push).not.toHaveBeenCalled();
  });
  test("keeps the link and offers a retry after a connection error", async () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    alert.mockClear();
    jest.spyOn(console, "warn").mockImplementation(() => {});
    jest.mocked(getSharedWorkout).mockRejectedValueOnce(new Error("offline"));
    render(<PendingAppLink />);
    await waitFor(() => expect(alert).toHaveBeenCalledWith("Unable to load workout", expect.any(String), expect.any(Array)));
    expect(store.getState().pending).not.toBeNull();
    act(() => alert.mock.calls[0][2]!.find((button) => button.text === "Try Again")!.onPress!());
    await waitFor(() => expect(mockRouter.push).toHaveBeenCalledTimes(1));
  });
  test("entry route saves the workout link for a signed-out user", () => {
    mockAuth = { isHydrated: true, isAuthenticated: false, user: null };
    mockParams = { sessionId: "session-2" };
    render(<ReceiveSharedWorkout />);
    expect(store.getState().pending).toMatchObject({ destination: { type: "shared-workout", sessionId: "session-2" }, ownerUid: null });
    expect(mockRouter.replace).toHaveBeenCalledWith("/");
  });
});
