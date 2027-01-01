import AppleHealthSync from "@/components/system/AppleHealthSync";
import { processAppleHealthExports, removeLateDuplicateWorkouts, retryPendingAppleHealthExports } from "@/services/apple-health-service";
import { useAppleHealthPreferencesStore } from "@/stores/apple-health-preferences-store";
import { useAppleHealthExportStore } from "@/stores/apple-health-export-store";
import { act, render } from "@testing-library/react-native";
import { AppState, Platform, type AppStateStatus } from "react-native";

jest.mock("@/services/apple-health-service", () => ({ processAppleHealthExports: jest.fn(), removeLateDuplicateWorkouts: jest.fn(), retryPendingAppleHealthExports: jest.fn() }));
let onChange: (state: AppStateStatus) => void;
const remove = jest.fn();
beforeEach(() => {
  jest.clearAllMocks();
  jest.replaceProperty(Platform, "OS", "ios");
  Object.defineProperty(AppState, "currentState", { configurable: true, writable: true, value: "active" });
  jest.mocked(processAppleHealthExports).mockResolvedValue(undefined);
  useAppleHealthPreferencesStore.setState({ enabledByUid: { alice: true } });
  useAppleHealthExportStore.setState({ jobs: {} });
  jest.spyOn(AppState, "addEventListener").mockImplementation((_, callback) => {
    onChange = callback;
    return { remove };
  });
});
afterEach(() => jest.restoreAllMocks());

test("starts processing and retries interrupted work on foreground", () => {
  const view = render(<AppleHealthSync uid="alice" />);
  expect(processAppleHealthExports).toHaveBeenCalledWith("alice");
  expect(retryPendingAppleHealthExports).toHaveBeenCalledWith("alice");
  jest.mocked(processAppleHealthExports).mockClear();
  act(() => onChange("background"));
  expect(processAppleHealthExports).not.toHaveBeenCalled();
  act(() => onChange("active"));
  expect(processAppleHealthExports).toHaveBeenCalledWith("alice");
  view.unmount();
  expect(remove).toHaveBeenCalled();
});

test("an account change processes only the new account", () => {
  const view = render(<AppleHealthSync uid="alice" />);
  jest.mocked(processAppleHealthExports).mockClear();
  view.rerender(<AppleHealthSync uid="bob" />);
  expect(processAppleHealthExports).toHaveBeenCalledTimes(1);
  expect(processAppleHealthExports).toHaveBeenCalledWith("bob");
});

test("opting in retries blocked work, while opting out does not retry it", () => {
  useAppleHealthPreferencesStore.setState({ enabledByUid: { alice: false } });
  render(<AppleHealthSync uid="alice" />);
  expect(retryPendingAppleHealthExports).not.toHaveBeenCalled();
  act(() => useAppleHealthPreferencesStore.getState().setEnabled("alice", true));
  expect(retryPendingAppleHealthExports).toHaveBeenCalledWith("alice");
});

test("Android processes exports for Health Connect", () => {
  jest.replaceProperty(Platform, "OS", "android");
  render(<AppleHealthSync uid="alice" />);
  expect(processAppleHealthExports).toHaveBeenCalledWith("alice");
  expect(retryPendingAppleHealthExports).toHaveBeenCalledWith("alice");
});

test("web never starts export processing", () => {
  jest.replaceProperty(Platform, "OS", "web");
  render(<AppleHealthSync uid="alice" />);
  expect(processAppleHealthExports).not.toHaveBeenCalled();
});

test("checks for late duplicates each time the app opens, only while connected", () => {
  render(<AppleHealthSync uid="alice" />);
  expect(removeLateDuplicateWorkouts).toHaveBeenCalledTimes(1);
  act(() => onChange("background"));
  act(() => onChange("active"));
  expect(removeLateDuplicateWorkouts).toHaveBeenCalledTimes(2);
  act(() => useAppleHealthPreferencesStore.getState().setEnabled("alice", false));
  act(() => onChange("background"));
  act(() => onChange("active"));
  expect(removeLateDuplicateWorkouts).toHaveBeenCalledTimes(2);
});
