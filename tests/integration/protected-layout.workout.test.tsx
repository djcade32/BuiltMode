import { usePendingAppLinkStore } from "@/stores/pending-app-link-store";
import { render, screen } from "@testing-library/react-native";
import ProtectedLayout from "../../app/(protected)/_layout";
import { storage } from "../../stores/mmkv-storage-wrapper";
import { useWorkoutStore } from "../../stores/workout-store";

const mockReplace = jest.fn();

jest.mock("expo-router", () => {
  const React = require("react");
  const { Text, View } = require("react-native");

  const MockStack = ({ children }: { children?: React.ReactNode }) => (
    <View>
      <Text>StackRendered</Text>
      {children}
    </View>
  );

  MockStack.Screen = ({ name }: { name: string }) => <Text>{`StackScreen:${name}`}</Text>;

  return {
    Redirect: ({ href }: { href: string }) => <Text>{`Redirect:${href}`}</Text>,
    Stack: MockStack,
    useRouter: () => ({
      replace: mockReplace,
    }),
    usePathname: () => null,
    useSegments: () => ["(protected)", "(tabs)"],
  };
});

jest.mock("../../stores/auth-store", () => ({
  useAuthStore: () => ({
    user: { uid: "user1" },
    isAuthenticated: true,
    isSigningIn: false,
    isHydrated: true,
    error: null,
    signin: jest.fn(),
    signup: jest.fn(),
    signout: jest.fn(),
  }),
}));


jest.mock("@/components/auth/TermsAcceptanceGate", () => ({ children }: any) => children);
jest.mock("@/components/system/HomeTimezoneSync", () => () => null);
jest.mock("@/components/system/AppleHealthSync", () => () => null);
jest.mock("@/components/system/PendingWorkoutPublisher", () => () => null);
jest.mock("@/stores/user-store", () => ({ useUserStore: () => ({ user: { uid: "user1" }, isUserHydrated: true }) }));
jest.mock("@/services/notification-service", () => ({
  registerPushToken: jest.fn(), handleInitialNotification: jest.fn(),
  subscribeToForegroundNotifications: jest.fn(() => jest.fn()), subscribeToNotificationOpens: jest.fn(() => jest.fn()),
  subscribeToPushTokenRefresh: jest.fn(() => jest.fn()),
}));

describe("active workout guard", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    storage.clearAll();
    usePendingAppLinkStore.setState({ pending: null, isHydrated: true });
    useWorkoutStore.setState({
      activeWorkoutDraft: null,
    });
  });

  test("renders protected stack when no active workout exists", () => {
    render(<ProtectedLayout />);

    expect(screen.getByText("StackRendered")).toBeTruthy();
    expect(screen.getByText("StackScreen:(onboarding)")).toBeTruthy();
    expect(screen.getByText("StackScreen:(tabs)")).toBeTruthy();
    expect(screen.getByText("StackScreen:workoutComplete")).toBeTruthy();
    expect(screen.queryByText("Redirect:/(protected)/activeWorkout")).toBeNull();
  });

  test("redirects to active workout screen when active workout exists", () => {
    useWorkoutStore.setState({
      activeWorkoutDraft: {
        sessionId: "abc123",
        uid: "user1",
        startedAtMs: 123456,
        exercises: [],
        status: "active",
        lastEditedAtMs: 123456,
      },
    });

    usePendingAppLinkStore.getState().receive({ type: "friend-invitation", uid: "sender" }, "user1");
    render(<ProtectedLayout />);
    expect(usePendingAppLinkStore.getState().pending).not.toBeNull();
    expect(mockReplace).not.toHaveBeenCalledWith(expect.objectContaining({ params: { inviteUid: "sender" } }));

    expect(mockReplace).toHaveBeenCalledWith("/(protected)/activeWorkout");
    expect(screen.getByText("StackRendered")).toBeTruthy();
  });

  test("redirects to workout complete when active workout is finishing", () => {
    useWorkoutStore.setState({
      activeWorkoutDraft: {
        sessionId: "abc123",
        uid: "user1",
        startedAtMs: 123456,
        exercises: [],
        status: "finishing",
        lastEditedAtMs: 123456,
      },
    });

    usePendingAppLinkStore.getState().receive({ type: "friend-invitation", uid: "sender" }, "user1");
    render(<ProtectedLayout />);
    expect(usePendingAppLinkStore.getState().pending).not.toBeNull();
    expect(mockReplace).not.toHaveBeenCalledWith(expect.objectContaining({ params: { inviteUid: "sender" } }));

    expect(mockReplace).toHaveBeenCalledWith("/(protected)/workoutComplete");
    expect(screen.getByText("StackRendered")).toBeTruthy();
  });
});
