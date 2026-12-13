import NotificationsButton from "@/components/home/NotificationsButton";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { onSnapshot } from "firebase/firestore";

const mockPush = jest.fn();
jest.mock("expo-router", () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock("@expo/vector-icons", () => ({ FontAwesome5: () => null }));
jest.mock("@/components/themed-text", () => ({ ThemedText: jest.requireActual("react-native").Text }));
jest.mock("@/lib/firebase", () => ({ db: {}, functions: {} }));
jest.mock("firebase/firestore", () => ({
  collection: jest.fn((_db, path) => ({ path })),
  where: jest.fn((...condition) => ({ condition })),
  limit: jest.fn((count) => ({ limit: count })),
  query: jest.fn((...parts) => parts),
  onSnapshot: jest.fn(),
}));

const mockUnsubscribe = jest.fn();
const publish = (size: number) => act(() => (onSnapshot as jest.Mock).mock.lastCall[1]({ size }));

beforeEach(() => {
  jest.clearAllMocks();
  (onSnapshot as jest.Mock).mockReturnValue(mockUnsubscribe);
});

test("listens for the user's unseen notifications and opens the inbox", () => {
  render(<NotificationsButton uid="alice" />);
  expect((onSnapshot as jest.Mock).mock.calls[0][0]).toEqual([
    { path: "users/alice/notifications" }, { condition: ["readAt", "==", null] }, { limit: 10 },
  ]);
  publish(0);
  expect(screen.queryByText("0")).toBeNull();
  fireEvent.press(screen.getByRole("button", { name: "Notifications" }));
  expect(mockPush).toHaveBeenCalledWith("/(protected)/notificationInbox");
});

test.each([[1, "1"], [9, "9"], [10, "9+"]])("%i unseen notifications show as %s", (count, label) => {
  render(<NotificationsButton uid="alice" />);
  publish(count);
  expect(screen.getByText(label)).toBeTruthy();
  expect(screen.getByRole("button", { name: `Notifications, ${label} unseen` })).toBeTruthy();
});

test("switching accounts never shows the previous account's count", () => {
  const view = render(<NotificationsButton uid="alice" />);
  publish(5);
  view.rerender(<NotificationsButton uid="bob" />);
  expect(mockUnsubscribe).toHaveBeenCalledTimes(1);
  expect(screen.queryByText("5")).toBeNull();
});

test("a listener error clears a stale badge", () => {
  const warning = jest.spyOn(console, "warn").mockImplementation(() => {});
  render(<NotificationsButton uid="alice" />);
  publish(3);
  act(() => (onSnapshot as jest.Mock).mock.lastCall[2](new Error("Unavailable")));
  expect(screen.queryByText("3")).toBeNull();
  warning.mockRestore();
});
