import AppleHealth from "@/app/(protected)/(onboarding)/appleHealth";
import { requestAppleHealthWorkoutAuthorization } from "@/services/apple-health-service";
import { useAppleHealthPreferencesStore } from "@/stores/apple-health-preferences-store";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { Alert, Platform } from "react-native";

const mockReplace = jest.fn();
const mockNextScreen = jest.fn();
const mockRedirect = jest.fn((_props: unknown) => null);
let mockUid = "alice";
jest.mock("expo-router", () => ({
  useRouter: () => ({ replace: mockReplace }),
  Redirect: (props: unknown) => mockRedirect(props),
}));
jest.mock("@/stores/auth-store", () => ({
  useAuthStore: Object.assign(() => ({ user: { uid: mockUid } }), { getState: () => ({ user: { uid: mockUid } }) }),
}));
jest.mock("@/stores/onboarding-store", () => ({ useOnboardingStore: () => ({ nextScreen: mockNextScreen }) }));
jest.mock("@/services/apple-health-service", () => ({ requestAppleHealthWorkoutAuthorization: jest.fn() }));
jest.mock("@/components/onboarding/OnboardingView", () => require("react-native").View);
jest.mock("@/components/themed-text", () => ({ ThemedText: require("react-native").Text }));
jest.mock("react-native-linear-gradient", () => require("react-native").View);

beforeEach(() => {
  jest.clearAllMocks();
  mockUid = "alice";
  jest.replaceProperty(Platform, "OS", "ios");
  useAppleHealthPreferencesStore.setState({ enabledByUid: {} });
  jest.spyOn(Alert, "alert").mockImplementation(() => {});
  jest.mocked(requestAppleHealthWorkoutAuthorization).mockResolvedValue("authorized");
});
afterEach(() => jest.restoreAllMocks());
const connect = () => fireEvent.press(screen.getByLabelText("Connect Apple Health"));

test("shows explanation without requesting permission and permits skipping once", () => {
  render(<AppleHealth />);
  expect(screen.getByText(/Only connect if these workouts belong/)).toBeTruthy();
  expect(screen.getByText(/skip saving a workout your watch already logged/)).toBeTruthy();
  expect(requestAppleHealthWorkoutAuthorization).not.toHaveBeenCalled();
  fireEvent.press(screen.getByText("Not now"));
  fireEvent.press(screen.getByText("Not now"));
  expect(mockNextScreen).toHaveBeenCalledTimes(1);
  expect(mockReplace).toHaveBeenCalledWith("/(protected)/(onboarding)/milestoneSharing");
  expect(useAppleHealthPreferencesStore.getState().enabledByUid).toEqual({});
});

test("authorized permission saves opt-in for the account before continuing", async () => {
  render(<AppleHealth />);
  connect();
  await waitFor(() => expect(mockNextScreen).toHaveBeenCalledTimes(1));
  expect(useAppleHealthPreferencesStore.getState().enabledByUid).toEqual({ alice: true });
});

test.each(["denied", "unavailable"] as const)("%s permits continuation without saving consent", async (result) => {
  jest.mocked(requestAppleHealthWorkoutAuthorization).mockResolvedValue(result);
  render(<AppleHealth />);
  connect();
  await waitFor(() => expect(Alert.alert).toHaveBeenCalled());
  expect(mockNextScreen).not.toHaveBeenCalled();
  act(() => jest.mocked(Alert.alert).mock.calls[0][2]![0].onPress!());
  expect(mockNextScreen).toHaveBeenCalledTimes(1);
  expect(useAppleHealthPreferencesStore.getState().enabledByUid).toEqual({});
});

test("dismissing without a decision does not opt in", async () => {
  jest.mocked(requestAppleHealthWorkoutAuthorization).mockResolvedValue("notDetermined");
  render(<AppleHealth />);
  connect();
  await waitFor(() => expect(mockNextScreen).toHaveBeenCalledTimes(1));
  expect(useAppleHealthPreferencesStore.getState().enabledByUid).toEqual({});
});

test("failure allows retry", async () => {
  jest.mocked(requestAppleHealthWorkoutAuthorization).mockRejectedValueOnce(new Error("Failed"));
  render(<AppleHealth />);
  connect();
  await waitFor(() => expect(Alert.alert).toHaveBeenCalledWith("Unable to connect Apple Health", expect.any(String)));
  expect(mockNextScreen).not.toHaveBeenCalled();
  connect();
  await waitFor(() => expect(mockNextScreen).toHaveBeenCalledTimes(1));
});

test("pending authorization disables both actions and prevents duplicate requests", async () => {
  let finish!: (status: "authorized") => void;
  jest.mocked(requestAppleHealthWorkoutAuthorization).mockReturnValue(new Promise((resolve) => { finish = resolve; }));
  render(<AppleHealth />);
  connect(); connect();
  fireEvent.press(screen.getByText("Not now"));
  expect(requestAppleHealthWorkoutAuthorization).toHaveBeenCalledTimes(1);
  expect(mockNextScreen).not.toHaveBeenCalled();
  expect(screen.getByLabelText("Connect Apple Health")).toBeDisabled();
  await act(async () => finish("authorized"));
  expect(mockNextScreen).toHaveBeenCalledTimes(1);
});

test.each(["account change", "unmount"])("%s during a request cannot save consent or navigate", async (change) => {
  let finish!: (status: "authorized") => void;
  jest.mocked(requestAppleHealthWorkoutAuthorization).mockReturnValue(new Promise((resolve) => { finish = resolve; }));
  const view = render(<AppleHealth />);
  connect();
  if (change === "unmount") view.unmount();
  else mockUid = "bob";
  await act(async () => finish("authorized"));
  expect(useAppleHealthPreferencesStore.getState().enabledByUid).toEqual({});
  expect(mockNextScreen).not.toHaveBeenCalled();
});

test("Android offers Health Connect and saves opt-in after authorization", async () => {
  jest.replaceProperty(Platform, "OS", "android");
  render(<AppleHealth />);
  expect(mockRedirect).not.toHaveBeenCalled();
  fireEvent.press(screen.getByLabelText("Connect Health Connect"));
  await waitFor(() => expect(mockNextScreen).toHaveBeenCalledTimes(1));
  expect(useAppleHealthPreferencesStore.getState().enabledByUid).toEqual({ alice: true });
});

test("web redirects without advancing an extra step or requesting access", () => {
  jest.replaceProperty(Platform, "OS", "web");
  render(<AppleHealth />);
  expect(mockRedirect).toHaveBeenCalledWith({ href: "/(protected)/(onboarding)/milestoneSharing" });
  expect(mockNextScreen).not.toHaveBeenCalled();
  expect(requestAppleHealthWorkoutAuthorization).not.toHaveBeenCalled();
});
