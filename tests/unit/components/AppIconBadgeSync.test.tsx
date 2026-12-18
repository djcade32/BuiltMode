import AppIconBadgeSync from "@/components/system/AppIconBadgeSync";
import { subscribeToUnseenNotificationCount } from "@/services/notification-inbox-service";
import { render } from "@testing-library/react-native";
import * as Notifications from "expo-notifications";

jest.mock("expo-notifications", () => ({ setBadgeCountAsync: jest.fn(async () => true) }));
jest.mock("@/services/notification-inbox-service", () => ({ subscribeToUnseenNotificationCount: jest.fn() }));

const mockUnsubscribe = jest.fn();
const subscribe = jest.mocked(subscribeToUnseenNotificationCount);
const onCount = (count: number) => subscribe.mock.lastCall![1](count);
const onError = () => subscribe.mock.lastCall![2](new Error("offline"));

beforeEach(() => {
  jest.clearAllMocks();
  subscribe.mockReturnValue(mockUnsubscribe);
  jest.spyOn(console, "warn").mockImplementation(() => {});
});

test("the app icon badge follows the unseen notification count", () => {
  render(<AppIconBadgeSync uid="alice" />);
  expect(subscribe).toHaveBeenCalledWith("alice", expect.any(Function), expect.any(Function));
  onCount(4);
  expect(Notifications.setBadgeCountAsync).toHaveBeenLastCalledWith(4);
  onCount(0);
  expect(Notifications.setBadgeCountAsync).toHaveBeenLastCalledWith(0);
});

test("signing out stops listening and clears the badge", () => {
  const { unmount } = render(<AppIconBadgeSync uid="alice" />);
  onCount(3);
  unmount();
  expect(mockUnsubscribe).toHaveBeenCalled();
  expect(Notifications.setBadgeCountAsync).toHaveBeenLastCalledWith(0);
});

test("a listener error clears a stale badge", () => {
  render(<AppIconBadgeSync uid="alice" />);
  onCount(5);
  onError();
  expect(Notifications.setBadgeCountAsync).toHaveBeenLastCalledWith(0);
});
