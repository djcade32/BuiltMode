import NotificationSetting from "@/components/settings/NotificationSetting";
import { areNotificationsEnabled, disableNotifications, requestNotificationPermission } from "@/services/notification-service";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { Alert, AppState, AppStateStatus, Linking } from "react-native";

jest.mock("@/services/notification-service", () => ({
  areNotificationsEnabled: jest.fn(), disableNotifications: jest.fn(), requestNotificationPermission: jest.fn(),
}));
jest.mock("expo-router", () => ({ useFocusEffect: (effect: () => void) => require("react").useEffect(effect, [effect]) }));
jest.mock("@expo/vector-icons", () => ({ Ionicons: "Icon" }));
jest.mock("@/components/themed-text", () => ({ ThemedText: require("react-native").Text }));
let onAppState: (state: AppStateStatus) => void;
const remove = jest.fn();

beforeEach(() => {
  jest.clearAllMocks();
  (areNotificationsEnabled as jest.Mock).mockResolvedValue(true);
  (disableNotifications as jest.Mock).mockResolvedValue(undefined);
  (requestNotificationPermission as jest.Mock).mockResolvedValue("enabled");
  jest.spyOn(Alert, "alert").mockImplementation(() => {});
  jest.spyOn(Linking, "openSettings").mockResolvedValue(undefined);
  jest.spyOn(AppState, "addEventListener").mockImplementation((_, callback) => {
    onAppState = callback;
    return { remove };
  });
});
afterEach(() => jest.restoreAllMocks());
const toggle = () => screen.getByLabelText("Allow notifications");
const ready = async () => { await waitFor(() => expect(toggle()).not.toBeDisabled()); };

test("shows actual permission without prompting and disables successfully", async () => {
  render(<NotificationSetting uid="alice" />);
  await ready();
  expect(toggle().props.value).toBe(true);
  expect(requestNotificationPermission).not.toHaveBeenCalled();
  (areNotificationsEnabled as jest.Mock).mockResolvedValue(false);
  fireEvent(toggle(), "valueChange", false);
  await waitFor(() => expect(toggle().props.value).toBe(false));
  expect(disableNotifications).toHaveBeenCalledWith("alice");
});

test("failed disable preserves the displayed state and reports the failure", async () => {
  (disableNotifications as jest.Mock).mockRejectedValueOnce(new Error("Offline"));
  render(<NotificationSetting uid="alice" />);
  await ready();
  fireEvent(toggle(), "valueChange", false);
  await waitFor(() => expect(Alert.alert).toHaveBeenCalled());
  await ready();
  expect(toggle().props.value).toBe(true);
});

test.each(["denied", "enabled"])("refreshes state after enabling returns %s", async (result) => {
  (areNotificationsEnabled as jest.Mock).mockResolvedValue(false);
  (requestNotificationPermission as jest.Mock).mockResolvedValue(result);
  render(<NotificationSetting uid="alice" />);
  await ready();
  (areNotificationsEnabled as jest.Mock).mockResolvedValue(result === "enabled");
  fireEvent(toggle(), "valueChange", true);
  await waitFor(() => expect(requestNotificationPermission).toHaveBeenCalledTimes(1));
  await ready();
  expect(toggle().props.value).toBe(result === "enabled");
});

test("previous denial opens Settings and updates on return", async () => {
  (areNotificationsEnabled as jest.Mock).mockResolvedValue(false);
  (requestNotificationPermission as jest.Mock).mockResolvedValueOnce("settings");
  render(<NotificationSetting uid="alice" />);
  await ready();
  fireEvent(toggle(), "valueChange", true);
  await waitFor(() => expect(Alert.alert).toHaveBeenCalled());
  await ready();
  await act(async () => { await jest.mocked(Alert.alert).mock.calls[0][2]![1].onPress!(); });
  expect(Linking.openSettings).toHaveBeenCalled();
  (areNotificationsEnabled as jest.Mock).mockResolvedValue(true);
  await act(async () => onAppState("active"));
  await ready();
  expect(toggle().props.value).toBe(true);
  expect(requestNotificationPermission).toHaveBeenCalledTimes(2);
});

test("external permission changes refresh without prompting and listeners clean up", async () => {
  const view = render(<NotificationSetting uid="alice" />);
  await ready();
  (areNotificationsEnabled as jest.Mock).mockResolvedValue(false);
  await act(async () => onAppState("active"));
  expect(toggle().props.value).toBe(false);
  expect(requestNotificationPermission).not.toHaveBeenCalled();
  view.unmount();
  expect(remove).toHaveBeenCalled();
});

test("lookup failure disables the toggle until a successful retry", async () => {
  (areNotificationsEnabled as jest.Mock).mockRejectedValueOnce(new Error("Unavailable"));
  render(<NotificationSetting uid="alice" />);
  await waitFor(() => expect(screen.getByText("Unable to check. Tap to retry.")).toBeTruthy());
  expect(toggle()).toBeDisabled();
  fireEvent.press(screen.getByText("Unable to check. Tap to retry."));
  await ready();
});

test("double toggles cannot send overlapping changes", async () => {
  let finish!: () => void;
  (disableNotifications as jest.Mock).mockReturnValue(new Promise<void>((resolve) => { finish = resolve; }));
  render(<NotificationSetting uid="alice" />);
  await ready();
  fireEvent(toggle(), "valueChange", false);
  fireEvent(toggle(), "valueChange", false);
  expect(disableNotifications).toHaveBeenCalledTimes(1);
  expect(toggle()).toBeDisabled();
  await act(async () => finish());
  await ready();
});
