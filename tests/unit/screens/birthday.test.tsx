import BirthdayScreen from "@/app/(protected)/(onboarding)/birthday";
import { useOnboardingStore } from "@/stores/onboarding-store";
import { signOutUser } from "@/services/auth-service";
import { deleteUnfinishedSignup } from "@/services/delete-account-service";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import React from "react";
import { Alert, Platform } from "react-native";

const mockReplace = jest.fn();
jest.mock("expo-router", () => ({ useRouter: () => ({ replace: mockReplace }) }));
jest.mock("@/lib/firestorage", () => ({ uploadImageAsync: jest.fn() }));
const mockResetAuth = jest.fn();
jest.mock("@/stores/auth-store", () => ({ useAuthStore: { getState: () => ({ reset: mockResetAuth }) } }));
jest.mock("@/services/auth-service", () => ({ signOutUser: jest.fn() }));
jest.mock("@/services/delete-account-service", () => ({ deleteUnfinishedSignup: jest.fn() }));
jest.mock("@/services/user-service", () => ({ createUserProfile: jest.fn() }));
jest.mock("react-native-linear-gradient", () => "LinearGradient");
jest.mock("@expo/ui/community/datetime-picker", () => ({ DateTimePicker: "DateTimePicker" }));

const picker = () => screen.getByTestId("birthday-picker");
const pick = (iso: string) => fireEvent(picker(), "valueChange", {}, new Date(iso));
const confirm = () => fireEvent.press(screen.getByText("CONFIRM BIRTHDAY"));
const tooYoung = "You must be 13 or older to use BuiltMode.";

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers({ now: new Date("2026-12-12T17:00:00Z") });
  jest.replaceProperty(Platform, "OS", "ios");
  useOnboardingStore.getState().resetState();
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

test("saves the chosen date and moves to metrics", () => {
  render(<BirthdayScreen />);
  confirm();
  expect(mockReplace).not.toHaveBeenCalled();
  pick("1995-06-14T12:00:00Z");
  confirm();
  expect(useOnboardingStore.getState()).toMatchObject({ birthday: "1995-06-14", currentScreen: 2 });
  expect(mockReplace).toHaveBeenCalledWith("/(protected)/(onboarding)/metrics");
});

test("skipping moves on without a birthday", () => {
  render(<BirthdayScreen />);
  pick("1995-06-14T12:00:00Z");
  fireEvent.press(screen.getByText("SKIP FOR NOW"));
  expect(useOnboardingStore.getState()).toMatchObject({ birthday: undefined, currentScreen: 2 });
  expect(mockReplace).toHaveBeenCalledWith("/(protected)/(onboarding)/metrics");
});

describe("an age under 13", () => {
  const pressAlertButton = (text: string) => {
    const buttons = (Alert.alert as jest.Mock).mock.calls.at(-1)[2];
    return act(async () => buttons.find((button: any) => button.text === text).onPress?.());
  };
  const enterUnderage = () => {
    render(<BirthdayScreen />);
    pick("2013-12-13T12:00:00Z");
    confirm();
  };
  beforeEach(() => jest.spyOn(Alert, "alert").mockImplementation(() => {}));

  test("asks to confirm the date, and blocks continuing and skipping", async () => {
    enterUnderage();
    expect(Alert.alert).toHaveBeenCalledWith("Is December 13, 2013 your birthday?", expect.any(String), expect.any(Array));
    await pressAlertButton("Change Date");
    expect(screen.getByText(tooYoung)).toBeTruthy();
    expect(screen.queryByText("SKIP FOR NOW")).toBeNull();
    expect(deleteUnfinishedSignup).not.toHaveBeenCalled();
    expect(mockReplace).not.toHaveBeenCalled();
    expect(useOnboardingStore.getState().birthday).toBeUndefined();
  });

  test("deletes the login and signs out once confirmed", async () => {
    enterUnderage();
    await pressAlertButton("Yes, Delete Login");
    expect(deleteUnfinishedSignup).toHaveBeenCalledTimes(1);
    expect(mockResetAuth).toHaveBeenCalledTimes(1);
    expect(signOutUser).toHaveBeenCalledTimes(1);
    expect(Alert.alert).toHaveBeenLastCalledWith("Login Deleted", tooYoung);
  });

  test("stays signed in and can retry when deletion fails", async () => {
    jest.spyOn(console, "error").mockImplementation(() => {});
    (deleteUnfinishedSignup as jest.Mock).mockRejectedValueOnce(new Error("offline"));
    enterUnderage();
    await pressAlertButton("Yes, Delete Login");
    expect(mockResetAuth).not.toHaveBeenCalled();
    expect(signOutUser).not.toHaveBeenCalled();
    expect(Alert.alert).toHaveBeenLastCalledWith("Unable to Delete Login", expect.any(String));
    confirm();
    await pressAlertButton("Yes, Delete Login");
    expect(deleteUnfinishedSignup).toHaveBeenCalledTimes(2);
  });
});

test("someone turning 13 today can continue, and a wrong date can be corrected", () => {
  jest.spyOn(Alert, "alert").mockImplementation(() => {});
  render(<BirthdayScreen />);
  pick("2023-12-12T12:00:00Z");
  confirm();
  pick("2013-12-12T12:00:00Z");
  expect(screen.queryByText(tooYoung)).toBeNull();
  confirm();
  expect(useOnboardingStore.getState().birthday).toBe("2013-12-12");
});

test("Android opens a dialog and saves the day shown, not the day before", () => {
  jest.replaceProperty(Platform, "OS", "android");
  render(<BirthdayScreen />);
  expect(screen.queryByTestId("birthday-picker")).toBeNull();
  fireEvent.press(screen.getByText("Select your birthday"));
  fireEvent(picker(), "dismiss");
  expect(screen.queryByTestId("birthday-picker")).toBeNull();
  fireEvent.press(screen.getByText("Select your birthday"));
  // Android's dialog reports midnight UTC, which is still June 13 in the US.
  pick("1995-06-14T00:00:00Z");
  expect(screen.getByText("June 14, 1995")).toBeTruthy();
  confirm();
  expect(useOnboardingStore.getState().birthday).toBe("1995-06-14");
});
