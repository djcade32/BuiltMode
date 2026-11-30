import PendingAppLink from "@/components/system/PendingAppLink";
import ReceiveInvitation from "@/app/invite/[uid]";
import { usePendingAppLinkStore as store } from "@/stores/pending-app-link-store";
import { act, render } from "@testing-library/react-native";

const mockRouter = { replace: jest.fn() };
let mockAuth: any;
let mockProfile: any;
let mockDraft: any;
let mockSegments: string[];
let mockParams: any;
jest.mock("expo-router", () => ({ Stack: { Screen: () => null }, useRouter: () => mockRouter, useSegments: () => mockSegments, useLocalSearchParams: () => mockParams }));
jest.mock("@/stores/auth-store", () => ({ useAuthStore: () => mockAuth }));
jest.mock("@/stores/user-store", () => ({ useUserStore: () => mockProfile }));
jest.mock("@/stores/workout-store", () => ({ useWorkoutStore: () => ({ activeWorkoutDraft: mockDraft }) }));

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
