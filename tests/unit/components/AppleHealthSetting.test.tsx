import AppleHealthSetting from "@/components/settings/AppleHealthSetting";
import { getAppleHealthWorkoutAuthorizationStatus, requestAppleHealthWorkoutAuthorization } from "@/services/apple-health-service";
import { useAppleHealthPreferencesStore } from "@/stores/apple-health-preferences-store";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { Alert, AppState, type AppStateStatus } from "react-native";

let mockUid = "alice";
jest.mock("@/stores/auth-store", () => ({ useAuthStore: { getState: () => ({ user: { uid: mockUid } }) } }));
jest.mock("@/services/apple-health-service", () => ({
  getAppleHealthWorkoutAuthorizationStatus: jest.fn(), requestAppleHealthWorkoutAuthorization: jest.fn(),
}));
jest.mock("expo-router", () => ({ useFocusEffect: (effect: () => void) => require("react").useEffect(effect, [effect]) }));
jest.mock("@expo/vector-icons", () => ({ Ionicons: "Icon" }));
jest.mock("@/components/themed-text", () => ({ ThemedText: require("react-native").Text }));
let onAppState: (state: AppStateStatus) => void;
const remove = jest.fn();
const toggle = () => screen.getByLabelText("Apple Health");
const ready = async () => { await waitFor(() => expect(toggle()).not.toBeDisabled()); };
const confirm = async () => {
  const buttons = jest.mocked(Alert.alert).mock.calls[0][2]!;
  await act(async () => { await buttons[1].onPress!(); });
};

beforeEach(() => {
  jest.resetAllMocks();
  mockUid = "alice";
  useAppleHealthPreferencesStore.setState({ enabledByUid: {} });
  jest.mocked(getAppleHealthWorkoutAuthorizationStatus).mockResolvedValue("notDetermined");
  jest.mocked(requestAppleHealthWorkoutAuthorization).mockResolvedValue("authorized");
  jest.spyOn(Alert, "alert").mockImplementation(() => {});
  jest.spyOn(AppState, "addEventListener").mockImplementation((_, callback) => {
    onAppState = callback;
    return { remove };
  });
});
afterEach(() => jest.restoreAllMocks());

test("existing system permission does not opt in an account or prompt automatically", async () => {
  jest.mocked(getAppleHealthWorkoutAuthorizationStatus).mockResolvedValue("authorized");
  render(<AppleHealthSetting uid="alice" />);
  await ready();
  expect(toggle().props.value).toBe(false);
  expect(requestAppleHealthWorkoutAuthorization).not.toHaveBeenCalled();
});

test("requires confirmation and saves opt-in only after authorization", async () => {
  render(<AppleHealthSetting uid="alice" />);
  await ready();
  fireEvent(toggle(), "valueChange", true);
  expect(requestAppleHealthWorkoutAuthorization).not.toHaveBeenCalled();
  expect(toggle()).toBeDisabled();
  expect(Alert.alert).toHaveBeenCalledWith("Connect Apple Health?", expect.stringContaining("skip saving a workout your watch already logged"), expect.any(Array), expect.any(Object));
  await confirm();
  expect(toggle().props.value).toBe(true);
  expect(useAppleHealthPreferencesStore.getState().enabledByUid.alice).toBe(true);
});

test("canceling confirmation does not request permission", async () => {
  render(<AppleHealthSetting uid="alice" />);
  await ready();
  fireEvent(toggle(), "valueChange", true);
  act(() => jest.mocked(Alert.alert).mock.calls[0][2]![0].onPress!());
  await ready();
  expect(requestAppleHealthWorkoutAuthorization).not.toHaveBeenCalled();
});

test.each(["denied", "notDetermined", "unavailable"] as const)("%s never saves opt-in", async (status) => {
  jest.mocked(requestAppleHealthWorkoutAuthorization).mockResolvedValue(status);
  render(<AppleHealthSetting uid="alice" />);
  await ready();
  fireEvent(toggle(), "valueChange", true);
  await confirm();
  expect(toggle().props.value).toBe(false);
  expect(useAppleHealthPreferencesStore.getState().enabledByUid.alice).toBeUndefined();
  if (status === "denied") expect(Alert.alert).toHaveBeenLastCalledWith("Apple Health access is off", expect.stringContaining("Health app"));
});

test("turning off changes only the local preference", async () => {
  useAppleHealthPreferencesStore.getState().setEnabled("alice", true);
  jest.mocked(getAppleHealthWorkoutAuthorizationStatus).mockResolvedValue("authorized");
  render(<AppleHealthSetting uid="alice" />);
  await ready();
  fireEvent(toggle(), "valueChange", false);
  expect(useAppleHealthPreferencesStore.getState().enabledByUid.alice).toBe(false);
  expect(toggle().props.value).toBe(false);
  expect(requestAppleHealthWorkoutAuthorization).not.toHaveBeenCalled();
});

test("refreshes revoked and restored access on return and removes its listener", async () => {
  useAppleHealthPreferencesStore.getState().setEnabled("alice", true);
  jest.mocked(getAppleHealthWorkoutAuthorizationStatus).mockResolvedValue("authorized");
  const view = render(<AppleHealthSetting uid="alice" />);
  await ready();
  jest.mocked(getAppleHealthWorkoutAuthorizationStatus).mockResolvedValue("denied");
  await act(async () => onAppState("active"));
  expect(toggle().props.value).toBe(false);
  jest.mocked(getAppleHealthWorkoutAuthorizationStatus).mockResolvedValue("authorized");
  await act(async () => onAppState("active"));
  expect(toggle().props.value).toBe(true);
  expect(requestAppleHealthWorkoutAuthorization).not.toHaveBeenCalled();
  view.unmount();
  expect(remove).toHaveBeenCalled();
});

test("permission failures allow retry without saving consent", async () => {
  jest.mocked(requestAppleHealthWorkoutAuthorization).mockRejectedValueOnce(new Error("Failed"));
  render(<AppleHealthSetting uid="alice" />);
  await ready();
  fireEvent(toggle(), "valueChange", true);
  await confirm();
  await ready();
  expect(Alert.alert).toHaveBeenLastCalledWith("Unable to connect Apple Health", expect.any(String));
  expect(useAppleHealthPreferencesStore.getState().enabledByUid.alice).toBeUndefined();
});

test("status errors expose a retry and unavailable builds disable the switch", async () => {
  jest.mocked(getAppleHealthWorkoutAuthorizationStatus).mockRejectedValueOnce(new Error("Failed"));
  render(<AppleHealthSetting uid="alice" />);
  await waitFor(() => expect(screen.getByText("Unable to check access. Tap to retry.")).toBeTruthy());
  expect(toggle()).toBeDisabled();
  jest.mocked(getAppleHealthWorkoutAuthorizationStatus).mockResolvedValue("unavailable");
  fireEvent.press(screen.getByText("Unable to check access. Tap to retry."));
  await waitFor(() => expect(screen.getByText("Unavailable on this device or app build")).toBeTruthy());
  expect(toggle()).toBeDisabled();
});

test("an account change during authorization cannot save consent", async () => {
  let finish!: (status: "authorized") => void;
  jest.mocked(requestAppleHealthWorkoutAuthorization).mockReturnValue(new Promise((resolve) => { finish = resolve; }));
  render(<AppleHealthSetting uid="alice" />);
  await ready();
  fireEvent(toggle(), "valueChange", true);
  const buttons = jest.mocked(Alert.alert).mock.calls[0][2]!;
  let pending: unknown;
  act(() => { pending = buttons[1].onPress!(); });
  mockUid = "bob";
  await act(async () => { finish("authorized"); await pending; });
  expect(useAppleHealthPreferencesStore.getState().enabledByUid).toEqual({});
});
