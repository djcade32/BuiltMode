import NotificationSettings from "@/app/(protected)/(tabs)/(profile)/notificationSettings";
import { useUserStore } from "@/stores/user-store";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import React from "react";

const mockBack = jest.fn();
jest.mock("expo-router", () => ({ useRouter: () => ({ back: mockBack }) }));
jest.mock("@/services/user-service", () => ({
  setWeeklyPlanReminder: jest.fn(), setWeeklyTargetReminder: jest.fn(), setCrewRecap: jest.fn(),
}));
jest.mock("@/components/settings/NotificationSetting", () => {
  const { Text } = require("react-native");
  return function MockNotificationSetting({ uid }: { uid: string }) {
    return <Text>{`Allow Notifications: ${uid}`}</Text>;
  };
});
jest.mock("@expo/vector-icons", () => ({ Feather: "Icon", FontAwesome5: "Icon", FontAwesome6: "Icon" }));
jest.mock("react-native-safe-area-context", () => ({ SafeAreaView: require("react-native").View }));

beforeEach(() => {
  mockBack.mockClear();
  useUserStore.setState({ user: { uid: "alice", weeklyTargetReminderEnabled: false } as any });
});

test("separates this device's switch from the weekly switches", () => {
  render(<NotificationSettings />);
  expect(screen.getAllByRole("header").map((header) => header.props.children)).toEqual(["THIS DEVICE", "WEEKLY"]);
  expect(screen.getByText("Allow Notifications: alice")).toBeTruthy();
  expect(screen.getByText("These apply to every device you use with this account.")).toBeTruthy();
});

test("shows the saved choice for each weekly switch", () => {
  render(<NotificationSettings />);
  expect(screen.getByLabelText("Weekly planning reminder").props.value).toBe(true);
  expect(screen.getByLabelText("Weekly target reminder").props.value).toBe(false);
  expect(screen.getByLabelText("Weekly crew recap").props.value).toBe(true);
});

test("follows the signed-in account", () => {
  render(<NotificationSettings />);
  act(() => useUserStore.setState({ user: { uid: "bob" } as any }));
  expect(screen.getByText("Allow Notifications: bob")).toBeTruthy();
  expect(screen.getByLabelText("Weekly target reminder").props.value).toBe(true);
});

test("goes back to Settings", () => {
  render(<NotificationSettings />);
  fireEvent.press(screen.getByLabelText("Back"));
  expect(mockBack).toHaveBeenCalledTimes(1);
});
