import { act, render } from "@testing-library/react-native";
import PendingMilestoneNotification from "@/components/system/PendingMilestoneNotification";
import { usePendingMilestoneNotificationStore as store } from "@/stores/pending-milestone-notification-store";
let mockAuth: any;
let mockProfile: any;
let mockDraft: any;
let mockSegments: string[];
const mockRouter = { push: jest.fn() };
jest.mock("expo-router", () => ({ useRouter: () => mockRouter, useSegments: () => mockSegments }));
jest.mock("@/stores/auth-store", () => ({ useAuthStore: () => mockAuth }));
jest.mock("@/stores/user-store", () => ({ useUserStore: () => mockProfile }));
jest.mock("@/stores/workout-store", () => ({ useWorkoutStore: () => ({ activeWorkoutDraft: mockDraft }) }));
beforeEach(() => {
  mockRouter.push.mockReset();
  mockAuth = { isHydrated: true, isAuthenticated: true, user: { uid: "alice" } };
  mockProfile = { isUserHydrated: true, user: { uid: "alice" } };
  mockSegments = []; mockDraft = null;
  store.setState({ pending: null, handled: [], isHydrated: true });
  store.getState().receive("alice", "mode_score_90");
});
test("opens private history once and consumes the notification", () => {
  const view = render(<PendingMilestoneNotification />);
  view.rerender(<PendingMilestoneNotification />);
  expect(mockRouter.push).toHaveBeenCalledTimes(1);
  expect(mockRouter.push).toHaveBeenCalledWith("/(protected)/(tabs)/(profile)/milestoneHistory", { withAnchor: true });
  act(() => store.getState().receive("alice", "mode_score_90"));
  expect(store.getState().pending).toBeNull();
});
test.each(["workout", "onboarding", "profile", "auth"])("defers while %s is not ready", (reason) => {
  if (reason === "workout") mockDraft = { status: "active" };
  if (reason === "onboarding") mockSegments = ["(onboarding)"];
  if (reason === "profile") mockProfile.isUserHydrated = false;
  if (reason === "auth") mockAuth.isAuthenticated = false;
  const view = render(<PendingMilestoneNotification />);
  expect(mockRouter.push).not.toHaveBeenCalled();
  mockDraft = null; mockSegments = []; mockProfile.isUserHydrated = true; mockAuth.isAuthenticated = true;
  view.rerender(<PendingMilestoneNotification />);
  expect(mockRouter.push).toHaveBeenCalledTimes(1);
});
test("switching accounts discards a notification for the previous account", () => {
  mockAuth.user.uid = "bob";
  render(<PendingMilestoneNotification />);
  expect(mockRouter.push).not.toHaveBeenCalled();
  expect(store.getState().pending).toBeNull();
});
test("an old clear cannot remove a newer notification", () => {
  const old = store.getState().pending!.receivedAt;
  store.getState().receive("alice", "mode_score_100");
  store.getState().clear(old);
  expect(store.getState().pending?.milestoneId).toBe("mode_score_100");
});
