import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import React from "react";
import { Alert } from "react-native";
import WeeklyTargetReminderSetting from "@/components/settings/WeeklyTargetReminderSetting";
import { setWeeklyTargetReminder } from "@/services/user-service";
import { useUserStore } from "@/stores/user-store";

jest.mock("@/services/user-service", () => ({ setWeeklyTargetReminder: jest.fn() }));
jest.mock("@expo/vector-icons", () => ({ Feather: "Feather" }));

const save = jest.mocked(setWeeklyTargetReminder);
const toggle = () => screen.getByLabelText("Weekly target reminder");
const savedChoice = () => useUserStore.getState().user?.weeklyTargetReminderEnabled;

beforeEach(() => {
  save.mockReset().mockImplementation(async (enabled) => enabled);
  useUserStore.setState({ user: { uid: "alice" } as any });
  jest.spyOn(Alert, "alert").mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

test("is on for accounts that never chose", () => {
  render(<WeeklyTargetReminderSetting uid="alice" />);
  expect(toggle().props.value).toBe(true);
});

test("shows a saved opt-out and can turn the reminder back on", async () => {
  useUserStore.setState({ user: { uid: "alice", weeklyTargetReminderEnabled: false } as any });
  render(<WeeklyTargetReminderSetting uid="alice" />);
  expect(toggle().props.value).toBe(false);
  fireEvent(toggle(), "valueChange", true);
  await waitFor(() => expect(savedChoice()).toBe(true));
  expect(toggle().props.value).toBe(true);
});

test("updates right away and stays locked until the choice is saved", async () => {
  let finish!: (enabled: boolean) => void;
  save.mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
  render(<WeeklyTargetReminderSetting uid="alice" />);
  fireEvent(toggle(), "valueChange", false);
  expect(toggle().props.value).toBe(false);
  expect(toggle()).toBeDisabled();
  expect(savedChoice()).toBeUndefined();
  await act(async () => finish(false));
  expect(toggle()).toBeEnabled();
  expect(savedChoice()).toBe(false);
  expect(save).toHaveBeenCalledWith(false);
});

test("goes back and shows an error when saving fails", async () => {
  save.mockRejectedValue(new Error("offline"));
  render(<WeeklyTargetReminderSetting uid="alice" />);
  fireEvent(toggle(), "valueChange", false);
  await waitFor(() => expect(Alert.alert).toHaveBeenCalled());
  expect(toggle().props.value).toBe(true);
  expect(toggle()).toBeEnabled();
});

test("a save that finishes after switching accounts does not change the new account", async () => {
  let finish!: (enabled: boolean) => void;
  save.mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
  render(<WeeklyTargetReminderSetting uid="alice" />);
  fireEvent(toggle(), "valueChange", false);
  act(() => useUserStore.setState({ user: { uid: "bob" } as any }));
  await act(async () => finish(false));
  expect(savedChoice()).toBeUndefined();
});
