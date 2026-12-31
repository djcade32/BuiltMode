import NotificationSettingsRow from "@/components/settings/NotificationSettingsRow";
import { areNotificationsEnabled } from "@/services/notification-service";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import React from "react";
import { AppState } from "react-native";

const mockPush = jest.fn();
let mockFocus: () => void;
jest.mock("expo-router", () => {
  const { useEffect } = require("react");
  return {
    useRouter: () => ({ push: mockPush }),
    useFocusEffect: (effect: () => void) => {
      mockFocus = effect;
      useEffect(effect, [effect]);
    },
  };
});
jest.mock("@/services/notification-service", () => ({ areNotificationsEnabled: jest.fn() }));
jest.mock("@expo/vector-icons", () => ({ Entypo: "Icon", Ionicons: "Icon" }));

const check = jest.mocked(areNotificationsEnabled);
let changeAppState: (state: string) => void;

beforeEach(() => {
  mockPush.mockClear();
  check.mockReset().mockResolvedValue(true);
  jest.spyOn(AppState, "addEventListener").mockImplementation((_, listener) => {
    changeAppState = listener as typeof changeAppState;
    return { remove: jest.fn() } as any;
  });
});
afterEach(() => jest.restoreAllMocks());

test.each([[true, "On"], [false, "Off"]])("shows whether notifications are on: %s", async (enabled, label) => {
  check.mockResolvedValue(enabled);
  render(<NotificationSettingsRow uid="alice" />);
  expect(await screen.findByText(label)).toBeTruthy();
  expect(check).toHaveBeenCalledWith("alice");
});

test("shows neither On nor Off when the check fails", async () => {
  check.mockRejectedValue(new Error("offline"));
  render(<NotificationSettingsRow uid="alice" />);
  await act(async () => {});
  expect(screen.getByText("Choose what you hear about")).toBeTruthy();
});

test("checks again after returning to the screen or the app", async () => {
  render(<NotificationSettingsRow uid="alice" />);
  expect(await screen.findByText("On")).toBeTruthy();

  check.mockResolvedValue(false);
  await act(async () => { mockFocus(); });
  expect(screen.getByText("Off")).toBeTruthy();

  check.mockResolvedValue(true);
  await act(async () => changeAppState("active"));
  expect(screen.getByText("On")).toBeTruthy();
});

test("opens the Notifications screen", async () => {
  render(<NotificationSettingsRow uid="alice" />);
  await act(async () => {});
  fireEvent.press(screen.getByText("Notifications"));
  expect(mockPush).toHaveBeenCalledWith("/(protected)/(tabs)/(profile)/notificationSettings");
});
