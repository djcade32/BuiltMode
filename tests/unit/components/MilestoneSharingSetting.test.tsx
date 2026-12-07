import React from "react";
import { Alert, AppState } from "react-native";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import MilestoneSharingSetting from "@/components/settings/MilestoneSharingSetting";
import { getMilestoneSharingPreference, setMilestoneSharingPreference } from "@/services/milestone-service";
import { useUserStore } from "@/stores/user-store";

jest.mock("@/services/milestone-service", () => ({
  getMilestoneSharingPreference: jest.fn(), setMilestoneSharingPreference: jest.fn(),
}));
jest.mock("@expo/vector-icons", () => ({ Feather: "Feather" }));
jest.mock("expo-router", () => ({
  useFocusEffect: (callback: () => void) => require("react").useEffect(callback, [callback]),
}));
const off = { enabled: false, enabledAt: null };
const on = { enabled: true, enabledAt: 123 };
const toggle = () => screen.getByLabelText("Automatically Share Milestones");
let foreground: (state: string) => void;
beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(getMilestoneSharingPreference).mockReset().mockResolvedValue(off);
  jest.mocked(setMilestoneSharingPreference).mockReset().mockResolvedValue(on);
  useUserStore.setState({ user: { uid: "alice" } as any });
  jest.spyOn(Alert, "alert").mockImplementation(() => {});
  jest.spyOn(AppState, "addEventListener").mockImplementation((_event, listener) => {
    foreground = listener as (state: string) => void;
    return { remove: jest.fn() };
  });
});
afterEach(() => { cleanup(); jest.restoreAllMocks(); });
const ready = async () => { render(<MilestoneSharingSetting uid="alice" />); await waitFor(() => expect(toggle()).toBeEnabled()); };

test("starts off and updates immediately without allowing duplicate saves", async () => {
  let resolve!: (value: any) => void;
  jest.mocked(setMilestoneSharingPreference).mockImplementation(() => new Promise((done) => { resolve = done; }));
  await ready();
  expect(toggle().props.value).toBe(false);
  act(() => { fireEvent(toggle(), "valueChange", true); fireEvent(toggle(), "valueChange", true); });
  expect(toggle().props.value).toBe(true);
  expect(toggle()).toBeDisabled();
  expect(setMilestoneSharingPreference).toHaveBeenCalledTimes(1);
  await act(async () => resolve(on));
  expect(toggle()).toBeEnabled();
});
test("loads an existing preference and can disable it", async () => {
  jest.mocked(getMilestoneSharingPreference).mockResolvedValue(on);
  jest.mocked(setMilestoneSharingPreference).mockResolvedValue(off);
  await ready();
  expect(toggle().props.value).toBe(true);
  fireEvent(toggle(), "valueChange", false);
  await waitFor(() => expect(setMilestoneSharingPreference).toHaveBeenCalledWith(false));
  await waitFor(() => expect(toggle()).toBeEnabled());
  expect(toggle().props.value).toBe(false);
});
test("failed saves roll back, alert and reconcile with the server", async () => {
  jest.mocked(setMilestoneSharingPreference).mockRejectedValue(new Error("offline"));
  await ready();
  fireEvent(toggle(), "valueChange", true);
  await waitFor(() => expect(Alert.alert).toHaveBeenCalled());
  await waitFor(() => expect(toggle()).toBeEnabled());
  expect(toggle().props.value).toBe(false);
  expect(getMilestoneSharingPreference).toHaveBeenCalledTimes(2);
});
test("a lost response is reconciled when the server actually saved the setting", async () => {
  jest.mocked(setMilestoneSharingPreference).mockRejectedValue(new Error("response lost"));
  await ready();
  jest.mocked(getMilestoneSharingPreference).mockResolvedValue(on);
  fireEvent(toggle(), "valueChange", true);
  await waitFor(() => expect(getMilestoneSharingPreference).toHaveBeenCalledTimes(2));
  await waitFor(() => expect(toggle()).toBeEnabled());
  expect(toggle().props.value).toBe(true);
});
test("read failures disable the toggle and expose retry", async () => {
  jest.mocked(getMilestoneSharingPreference).mockRejectedValueOnce(new Error("offline"));
  render(<MilestoneSharingSetting uid="alice" />);
  const retry = await screen.findByText("Unable to load preference. Tap to retry.");
  expect(toggle()).toBeDisabled();
  fireEvent.press(retry);
  await waitFor(() => expect(toggle()).toBeEnabled());
});
test("refreshes after returning to the foreground", async () => {
  await ready();
  jest.mocked(getMilestoneSharingPreference).mockResolvedValue(on);
  await act(async () => foreground("active"));
  expect(toggle().props.value).toBe(true);
});
test("a stale foreground read cannot overwrite a newer toggle", async () => {
  let resolve!: (value: any) => void;
  await ready();
  jest.mocked(getMilestoneSharingPreference).mockImplementationOnce(() => new Promise((done) => { resolve = done; }));
  act(() => foreground("active"));
  fireEvent(toggle(), "valueChange", true);
  await waitFor(() => expect(toggle()).toBeEnabled());
  await act(async () => resolve(off));
  expect(toggle().props.value).toBe(true);
});
test("switching accounts ignores an old account's pending failure", async () => {
  let reject!: (error: Error) => void;
  jest.mocked(setMilestoneSharingPreference).mockImplementation(() => new Promise((_done, fail) => { reject = fail; }));
  const view = render(<MilestoneSharingSetting uid="alice" />);
  await waitFor(() => expect(toggle()).toBeEnabled());
  fireEvent(toggle(), "valueChange", true);
  act(() => useUserStore.setState({ user: { uid: "bob" } as any }));
  view.rerender(<MilestoneSharingSetting uid="bob" />);
  await act(async () => reject(new Error("offline")));
  await waitFor(() => expect(toggle()).toBeEnabled());
  expect(toggle().props.value).toBe(false);
  expect(Alert.alert).not.toHaveBeenCalled();
});
