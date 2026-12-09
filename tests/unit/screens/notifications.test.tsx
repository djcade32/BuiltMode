import Notifications from "@/app/(protected)/(onboarding)/notifications";
import { requestNotificationPermission } from "@/services/notification-service";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { Alert, Linking, Platform } from "react-native";

const mockReplace = jest.fn();
const mockNextScreen = jest.fn();
jest.mock("expo-router", () => ({ useRouter: () => ({ replace: mockReplace }) }));
jest.mock("@/stores/onboarding-store", () => ({ useOnboardingStore: () => ({ nextScreen: mockNextScreen }) }));
jest.mock("@/services/notification-service", () => ({ requestNotificationPermission: jest.fn() }));
jest.mock("@/components/onboarding/OnboardingView", () => require("react-native").View);
jest.mock("@/components/themed-text", () => ({ ThemedText: require("react-native").Text }));
jest.mock("react-native-linear-gradient", () => require("react-native").View);

beforeEach(() => {
  jest.clearAllMocks();
  jest.replaceProperty(Platform, "OS", "ios");
  jest.spyOn(Alert, "alert").mockImplementation(() => {});
  jest.spyOn(Linking, "openSettings").mockResolvedValue(undefined);
  (requestNotificationPermission as jest.Mock).mockResolvedValue("enabled");
});
afterEach(() => jest.restoreAllMocks());

test("explains actual notifications without requesting on mount, and allows skipping", () => {
  render(<Notifications />);
  expect(screen.getByText("Round complete")).toBeTruthy();
  expect(requestNotificationPermission).not.toHaveBeenCalled();
  fireEvent.press(screen.getByText("Not now"));
  expect(requestNotificationPermission).not.toHaveBeenCalled();
  expect(mockReplace).toHaveBeenCalledWith("/(protected)/(onboarding)/appleHealth");
  expect(mockNextScreen).toHaveBeenCalledTimes(1);
});

test.each(["enabled", "denied"])("continues onboarding after the system prompt returns %s", async (result) => {
  (requestNotificationPermission as jest.Mock).mockResolvedValue(result);
  render(<Notifications />);
  fireEvent.press(screen.getByLabelText("Enable notifications"));
  await waitFor(() => expect(mockNextScreen).toHaveBeenCalledTimes(1));
  expect(mockReplace).toHaveBeenCalledWith("/(protected)/(onboarding)/appleHealth");
});

test("prevents repeated requests and skipping while the prompt is open", async () => {
  let resolve!: (result: string) => void;
  (requestNotificationPermission as jest.Mock).mockReturnValue(new Promise((done) => { resolve = done; }));
  render(<Notifications />);
  fireEvent.press(screen.getByLabelText("Enable notifications"));
  fireEvent.press(screen.getByLabelText("Enable notifications"));
  fireEvent.press(screen.getByText("Not now"));
  expect(requestNotificationPermission).toHaveBeenCalledTimes(1);
  expect(mockNextScreen).not.toHaveBeenCalled();
  await act(async () => resolve("enabled"));
  expect(mockNextScreen).toHaveBeenCalledTimes(1);
});

test("previous denial offers Settings and lets the user retry after returning", async () => {
  (requestNotificationPermission as jest.Mock).mockResolvedValueOnce("settings");
  render(<Notifications />);
  fireEvent.press(screen.getByLabelText("Enable notifications"));
  await waitFor(() => expect(Alert.alert).toHaveBeenCalled());
  expect(mockNextScreen).not.toHaveBeenCalled();
  const buttons = jest.mocked(Alert.alert).mock.calls[0][2]!;
  await act(async () => { await buttons.find((button) => button.text === "Open Settings")!.onPress!(); });
  expect(Linking.openSettings).toHaveBeenCalledTimes(1);
  fireEvent.press(screen.getByLabelText("Enable notifications"));
  await waitFor(() => expect(mockNextScreen).toHaveBeenCalledTimes(1));
});

test("previous denial can be skipped from the alert", async () => {
  (requestNotificationPermission as jest.Mock).mockResolvedValue("settings");
  render(<Notifications />);
  fireEvent.press(screen.getByLabelText("Enable notifications"));
  await waitFor(() => expect(Alert.alert).toHaveBeenCalled());
  act(() => { jest.mocked(Alert.alert).mock.calls[0][2]![0].onPress!(); });
  expect(mockNextScreen).toHaveBeenCalledTimes(1);
});

test("a request failure permits retry or skipping", async () => {
  (requestNotificationPermission as jest.Mock).mockRejectedValueOnce(new Error("Unavailable"));
  render(<Notifications />);
  fireEvent.press(screen.getByLabelText("Enable notifications"));
  await waitFor(() => expect(Alert.alert).toHaveBeenCalledWith("Unable to enable notifications", expect.any(String)));
  expect(mockNextScreen).not.toHaveBeenCalled();
  fireEvent.press(screen.getByText("Not now"));
  expect(mockNextScreen).toHaveBeenCalledTimes(1);
});


test.each(["ios", "android"] as const)("%s continues to the health connection step", (platform) => {
  jest.replaceProperty(Platform, "OS", platform);
  render(<Notifications />);
  fireEvent.press(screen.getByText("Not now"));
  expect(mockReplace).toHaveBeenCalledWith("/(protected)/(onboarding)/appleHealth");
});

test.each(["web"] as const)("%s continues to milestone sharing", (platform) => {
  jest.replaceProperty(Platform, "OS", platform);
  render(<Notifications />);
  fireEvent.press(screen.getByText("Not now"));
  expect(mockReplace).toHaveBeenCalledWith("/(protected)/(onboarding)/milestoneSharing");
  expect(mockNextScreen).toHaveBeenCalledTimes(1);
});
