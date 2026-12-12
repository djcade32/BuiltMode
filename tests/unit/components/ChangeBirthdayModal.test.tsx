import ChangeBirthdayModal from "@/components/settings/ChangeBirthdayModal";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import React from "react";
import { Platform } from "react-native";

jest.mock("@expo/ui/community/datetime-picker", () => ({ DateTimePicker: "DateTimePicker" }));
jest.mock("@expo/vector-icons", () => ({ Feather: "Icon", FontAwesome5: "Icon" }));

const onClose = jest.fn();
const onSave = jest.fn();
const renderModal = (currentBirthday?: string) =>
  render(
    <ChangeBirthdayModal
      currentBirthday={currentBirthday}
      isSubmitting={false}
      onClose={onClose}
      onSave={onSave}
    />,
  );
const pick = (iso: string) => fireEvent(screen.getByTestId("birthday-picker"), "valueChange", {}, new Date(iso));
const press = (text: string) => act(async () => { fireEvent.press(screen.getByText(text)); });

beforeEach(() => {
  jest.clearAllMocks();
  onSave.mockResolvedValue(undefined);
  jest.useFakeTimers({ now: new Date("2026-12-12T17:00:00Z") });
  jest.replaceProperty(Platform, "OS", "ios");
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

test("saves a changed date and closes", async () => {
  renderModal("1995-06-14");
  await press("Save");
  expect(onSave).not.toHaveBeenCalled();
  pick("1996-07-15T12:00:00Z");
  await press("Save");
  expect(onSave).toHaveBeenCalledWith("1996-07-15");
  expect(onClose).toHaveBeenCalledTimes(1);
});

test("refuses an age under 13", async () => {
  renderModal();
  pick("2013-12-13T12:00:00Z");
  await press("Save");
  expect(screen.getByText("You must be 13 or older to use BuiltMode.")).toBeTruthy();
  expect(onSave).not.toHaveBeenCalled();
});

test("removes a saved birthday, and offers that only when there is one", async () => {
  const view = renderModal("1995-06-14");
  await press("Remove Birthday");
  expect(onSave).toHaveBeenCalledWith(null);
  view.unmount();
  renderModal();
  expect(screen.queryByText("Remove Birthday")).toBeNull();
});

test("stays open with an error when saving fails", async () => {
  jest.spyOn(console, "error").mockImplementation(() => {});
  onSave.mockRejectedValue(new Error("offline"));
  renderModal();
  pick("1995-06-14T12:00:00Z");
  await press("Save");
  expect(screen.getByText(/could not save your birthday/)).toBeTruthy();
  expect(onClose).not.toHaveBeenCalled();
});
