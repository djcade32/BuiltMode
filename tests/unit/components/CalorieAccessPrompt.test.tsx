import CalorieAccessPrompt from "@/components/system/CalorieAccessPrompt";
import {
  getAppleHealthWorkoutAuthorizationStatus,
  requestAppleHealthWorkoutAuthorization,
} from "@/services/apple-health-service";
import { useAppReviewStore } from "@/stores/app-review-store";
import { useAppleHealthPreferencesStore } from "@/stores/apple-health-preferences-store";
import { mmkvStorage } from "@/stores/mmkv-storage-wrapper";
import { usePendingAppLinkStore } from "@/stores/pending-app-link-store";
import { usePendingMilestoneNotificationStore } from "@/stores/pending-milestone-notification-store";
import { useWorkoutStore } from "@/stores/workout-store";
import { act, render } from "@testing-library/react-native";
import { Alert, AppState, Platform } from "react-native";

let mockPath = "/";
let mockUid = "alice";
jest.mock("expo-router", () => ({ usePathname: () => mockPath }));
jest.mock("@/stores/auth-store", () => ({ useAuthStore: { getState: () => ({ user: { uid: mockUid } }) } }));
jest.mock("@/services/apple-health-service", () => ({
  getAppleHealthWorkoutAuthorizationStatus: jest.fn(),
  requestAppleHealthWorkoutAuthorization: jest.fn(),
}));

const settle = () => act(async () => { await jest.advanceTimersByTimeAsync(2000); });
const asked = () => useAppleHealthPreferencesStore.getState().calorieAccessAskedByUid.alice === true;
const press = (label: string) => act(async () => {
  const buttons = jest.mocked(Alert.alert).mock.calls[0][2]!;
  await buttons.find(({ text }) => text === label)!.onPress!();
});

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  mockPath = "/";
  mockUid = "alice";
  jest.replaceProperty(Platform, "OS", "ios");
  jest.spyOn(Alert, "alert").mockImplementation(() => {});
  jest.spyOn(AppState, "addEventListener").mockReturnValue({ remove: jest.fn() } as any);
  Object.defineProperty(AppState, "currentState", { configurable: true, value: "active" });
  jest.mocked(getAppleHealthWorkoutAuthorizationStatus).mockResolvedValue("authorized");
  jest.mocked(requestAppleHealthWorkoutAuthorization).mockResolvedValue("authorized");
  useAppleHealthPreferencesStore.setState({ enabledByUid: { alice: true }, calorieAccessAskedByUid: {} });
  useWorkoutStore.setState({ activeWorkoutDraft: null });
  usePendingAppLinkStore.setState({ pending: null });
  usePendingMilestoneNotificationStore.setState({ pending: null });
  useAppReviewStore.setState({ pending: null });
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

test.each([["ios", "Apple Health"], ["android", "Health Connect"]] as const)(
  "%s: Continue requests access and does not ask again",
  async (platform, appName) => {
    jest.replaceProperty(Platform, "OS", platform);
    const view = render(<CalorieAccessPrompt uid="alice" />);
    await settle();
    expect(Alert.alert).toHaveBeenCalledWith(
      "See calories on your workouts", expect.stringContaining(appName), expect.any(Array), expect.any(Object),
    );
    expect(requestAppleHealthWorkoutAuthorization).not.toHaveBeenCalled();
    await press("Continue");
    expect(requestAppleHealthWorkoutAuthorization).toHaveBeenCalledTimes(1);
    expect(asked()).toBe(true);

    view.unmount();
    render(<CalorieAccessPrompt uid="alice" />);
    await settle();
    expect(Alert.alert).toHaveBeenCalledTimes(1);
  },
);

test("Not now is remembered after a restart without requesting access", async () => {
  render(<CalorieAccessPrompt uid="alice" />);
  await settle();
  await press("Not now");
  expect(requestAppleHealthWorkoutAuthorization).not.toHaveBeenCalled();

  const saved = await mmkvStorage.getItem("apple-health-preferences");
  useAppleHealthPreferencesStore.setState({ calorieAccessAskedByUid: {} });
  await mmkvStorage.setItem("apple-health-preferences", saved!);
  await useAppleHealthPreferencesStore.persist.rehydrate();
  expect(asked()).toBe(true);
});

test("never-connected and newly connected accounts are not prompted", async () => {
  useAppleHealthPreferencesStore.setState({ enabledByUid: {} });
  render(<CalorieAccessPrompt uid="alice" />);
  await settle();
  act(() => useAppleHealthPreferencesStore.getState().setEnabled("alice", true));
  await settle();
  expect(Alert.alert).not.toHaveBeenCalled();
});

test("does not prompt when workout access was removed", async () => {
  jest.mocked(getAppleHealthWorkoutAuthorizationStatus).mockResolvedValue("denied");
  render(<CalorieAccessPrompt uid="alice" />);
  await settle();
  expect(Alert.alert).not.toHaveBeenCalled();
  expect(asked()).toBe(false);
});

test.each([
  ["another screen", () => { mockPath = "/feed"; }],
  ["an active workout", () => useWorkoutStore.setState({ activeWorkoutDraft: { status: "active" } as any })],
  ["a pending link", () => usePendingAppLinkStore.setState({ pending: {} as any })],
  ["a pending milestone", () => usePendingMilestoneNotificationStore.setState({ pending: {} as any })],
  ["a pending app review", () => useAppReviewStore.setState({ pending: { uid: "alice", sessionId: "w1" } })],
])("waits during %s", async (_name, setUp) => {
  setUp();
  render(<CalorieAccessPrompt uid="alice" />);
  await settle();
  expect(Alert.alert).not.toHaveBeenCalled();
  expect(asked()).toBe(false);
});

test("an account change before Continue does not request access", async () => {
  render(<CalorieAccessPrompt uid="alice" />);
  await settle();
  mockUid = "bob";
  await press("Continue");
  expect(requestAppleHealthWorkoutAuthorization).not.toHaveBeenCalled();
});

test("a failed request explains how to try again", async () => {
  jest.mocked(requestAppleHealthWorkoutAuthorization).mockRejectedValueOnce(new Error("Failed"));
  render(<CalorieAccessPrompt uid="alice" />);
  await settle();
  await press("Continue");
  expect(Alert.alert).toHaveBeenLastCalledWith("Unable to open Apple Health", expect.stringContaining("BuiltMode Settings"));
});
