import React from "react";
import { act, render } from "@testing-library/react-native";
import { AppState, AppStateStatus, Platform } from "react-native";
import WorkoutNotificationLifecycle from "@/components/system/WorkoutNotificationLifecycle";
import { useWorkoutStore } from "@/stores/workout-store";
import { useUserStore } from "@/stores/user-store";
import { useNotificationPreferencesStore } from "@/stores/notification-preferences-store";

const mockReconcile = jest.fn().mockResolvedValue(undefined);
const mockRemoveAuth = jest.fn();
jest.mock("@/services/widgets/workout-live-activity-service.android", () => ({
  reconcileWorkoutNotification: (...args: unknown[]) => mockReconcile(...args),
}));
jest.mock("@/lib/firebase", () => ({ auth: {} }));
jest.mock("firebase/auth", () => ({ onAuthStateChanged: () => mockRemoveAuth }));
jest.mock("@/stores/workout-store", () => ({ useWorkoutStore: jest.requireActual("zustand").create(() => ({})) }));
jest.mock("@/stores/user-store", () => ({ useUserStore: jest.requireActual("zustand").create(() => ({})) }));
jest.mock("@/stores/notification-preferences-store", () => ({ useNotificationPreferencesStore: jest.requireActual("zustand").create(() => ({})) }));

beforeEach(() => {
  jest.clearAllMocks();
  jest.replaceProperty(Platform, "OS", "android");
});
afterEach(() => jest.restoreAllMocks());

test("reconciles startup, completion/discard, sign-out, opt-out and app resume", () => {
  let onChange: (state: AppStateStatus) => void = () => {};
  const remove = jest.fn();
  jest.spyOn(AppState, "addEventListener").mockImplementation((_event, listener) => {
    onChange = listener;
    return { remove };
  });
  const view = render(<WorkoutNotificationLifecycle />);
  expect(mockReconcile).toHaveBeenLastCalledWith(true);
  act(() => useWorkoutStore.setState({ isWorkoutComplete: true }));
  expect(mockReconcile).toHaveBeenLastCalledWith(false);
  act(() => useWorkoutStore.setState({ activeWorkoutDraft: null }));
  act(() => useUserStore.setState({ user: null }));
  act(() => useNotificationPreferencesStore.setState({ enabledByUid: { user: false } }));
  expect(mockReconcile).toHaveBeenCalledTimes(5);
  act(() => onChange("active"));
  expect(mockReconcile).toHaveBeenLastCalledWith(true);
  view.unmount();
  expect(remove).toHaveBeenCalled();
  expect(mockRemoveAuth).toHaveBeenCalled();
  const count = mockReconcile.mock.calls.length;
  act(() => useWorkoutStore.setState({ isWorkoutComplete: false }));
  expect(mockReconcile).toHaveBeenCalledTimes(count);
});

test("does not initialize Android notification lifecycle on iOS", () => {
  jest.replaceProperty(Platform, "OS", "ios");
  render(<WorkoutNotificationLifecycle />);
  expect(mockReconcile).not.toHaveBeenCalled();
});
