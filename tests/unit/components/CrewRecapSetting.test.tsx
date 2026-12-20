import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import React from "react";
import { Alert } from "react-native";
import CrewRecapSetting from "@/components/settings/CrewRecapSetting";
import { setCrewRecap } from "@/services/user-service";
import { useUserStore } from "@/stores/user-store";

jest.mock("@/services/user-service", () => ({ setCrewRecap: jest.fn() }));
jest.mock("@expo/vector-icons", () => ({ Feather: "Feather" }));

const save = jest.mocked(setCrewRecap);
const toggle = () => screen.getByLabelText("Weekly crew recap");
const savedChoice = () => useUserStore.getState().user?.crewRecapEnabled;

beforeEach(() => {
  save.mockReset().mockImplementation(async (enabled) => enabled);
  useUserStore.setState({ user: { uid: "alice" } as any });
  jest.spyOn(Alert, "alert").mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

test("is on for accounts that never chose", () => {
  render(<CrewRecapSetting uid="alice" />);
  expect(toggle().props.value).toBe(true);
});

test("shows a saved opt-out and can turn the recap back on", async () => {
  useUserStore.setState({ user: { uid: "alice", crewRecapEnabled: false } as any });
  render(<CrewRecapSetting uid="alice" />);
  expect(toggle().props.value).toBe(false);
  fireEvent(toggle(), "valueChange", true);
  await waitFor(() => expect(savedChoice()).toBe(true));
  expect(toggle().props.value).toBe(true);
});

test("updates right away and stays locked until the choice is saved", async () => {
  let finish!: (enabled: boolean) => void;
  save.mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
  render(<CrewRecapSetting uid="alice" />);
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
  render(<CrewRecapSetting uid="alice" />);
  fireEvent(toggle(), "valueChange", false);
  await waitFor(() => expect(Alert.alert).toHaveBeenCalled());
  expect(toggle().props.value).toBe(true);
  expect(toggle()).toBeEnabled();
});

test("a save that finishes after switching accounts does not change the new account", async () => {
  let finish!: (enabled: boolean) => void;
  save.mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
  render(<CrewRecapSetting uid="alice" />);
  fireEvent(toggle(), "valueChange", false);
  act(() => useUserStore.setState({ user: { uid: "bob" } as any }));
  await act(async () => finish(false));
  expect(savedChoice()).toBeUndefined();
});
