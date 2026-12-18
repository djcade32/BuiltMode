jest.mock("@/components/system/PendingMilestoneNotification", () => () => null);
jest.mock("@/components/system/AppIconBadgeSync", () => () => null);
import { usePendingAppLinkStore } from "@/stores/pending-app-link-store";
import { act, render, screen } from "@testing-library/react-native";
import ProtectedLayout from "../../app/(protected)/_layout";
import { storage } from "../../stores/mmkv-storage-wrapper";
import { useWorkoutStore } from "../../stores/workout-store";

const mockReplace = jest.fn();
const mockActivateKeepAwake = jest.fn();
const mockDeactivateKeepAwake = jest.fn();
let mockAuthenticated = true;
let mockPathname: string | null = null;

// Model the hook's mounted lifetime without relying on native idle timers in Jest.
jest.mock("expo-keep-awake", () => ({
  useKeepAwake: (tag: string) => {
    const React = require("react");
    React.useEffect(() => {
      mockActivateKeepAwake(tag);
      return () => mockDeactivateKeepAwake(tag);
    }, [tag]);
  },
}));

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
    usePathname: () => mockPathname,
    useSegments: () => ["(protected)", "(tabs)"],
  };
});

jest.mock("../../stores/auth-store", () => ({
  useAuthStore: () => ({
    user: { uid: "user1" },
    isAuthenticated: mockAuthenticated,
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
    mockAuthenticated = true;
    mockPathname = null;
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
    expect(mockActivateKeepAwake).not.toHaveBeenCalled();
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
    expect(mockActivateKeepAwake).toHaveBeenCalledWith("builtmode-active-workout");
    expect(screen.getByText("StackRendered")).toBeTruthy();
  });

  test("lets users check an exercise's PRs during an active workout", () => {
    mockPathname = "/exercise/bench-press";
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

    render(<ProtectedLayout />);
    expect(mockReplace).not.toHaveBeenCalled();
  });

  test("lets users open a new PR from workout complete", () => {
    mockPathname = "/exercise/back-squat";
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

    render(<ProtectedLayout />);
    expect(mockReplace).not.toHaveBeenCalled();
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
    expect(mockActivateKeepAwake).not.toHaveBeenCalled();
    expect(screen.getByText("StackRendered")).toBeTruthy();
  });

  test.each(["complete", "cancel", "sign out", "change account"])("releases keep-awake when users %s", (action) => {
    const draft = {
      sessionId: "awake-workout", uid: "user1", startedAtMs: 123456,
      exercises: [], status: "active" as const, lastEditedAtMs: 123456,
    };
    useWorkoutStore.setState({ activeWorkoutDraft: draft });
    const view = render(<ProtectedLayout />);
    expect(mockActivateKeepAwake).toHaveBeenCalledTimes(1);
    // Ordinary rerenders must not release and reacquire the lock.
    view.rerender(<ProtectedLayout />);
    expect(mockActivateKeepAwake).toHaveBeenCalledTimes(1);
    expect(mockDeactivateKeepAwake).not.toHaveBeenCalled();
    act(() => {
      if (action === "complete") {
        useWorkoutStore.setState({ activeWorkoutDraft: { ...draft, status: "finishing" } });
      } else if (action === "cancel") {
        useWorkoutStore.setState({ activeWorkoutDraft: null });
      } else if (action === "change account") {
        useWorkoutStore.setState({ activeWorkoutDraft: { ...draft, uid: "another-user" } });
      } else {
        mockAuthenticated = false;
      }
    });
    view.rerender(<ProtectedLayout />);
    expect(mockDeactivateKeepAwake).toHaveBeenCalledTimes(1);
    expect(mockDeactivateKeepAwake).toHaveBeenCalledWith("builtmode-active-workout");
  });
});
