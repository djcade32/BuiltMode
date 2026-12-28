import React from "react";
import { fireEvent, render } from "@testing-library/react-native";
import RestTimerSheet from "@/components/workout/RestTimerSheet";
import RestTimerLabel from "@/components/workout/RestTimerLabel";

it("saves a preset with adjustments only after Save is pressed", () => {
  const onSave = jest.fn();
  const onClose = jest.fn();
  const view = render(<RestTimerSheet name="Press" isSuperset={false} onSave={onSave} onClose={onClose} />);
  fireEvent.press(view.getByLabelText("Set rest to 1:30"));
  fireEvent.press(view.getByLabelText("Increase rest by 15 seconds"));
  expect(onSave).not.toHaveBeenCalled();
  fireEvent.press(view.getByText("SAVE REST TIMER"));
  expect(onSave).toHaveBeenCalledWith(105);
  expect(onClose).toHaveBeenCalledTimes(1);
});

it("stops decreasing at 15 seconds and cancels without saving", () => {
  const onSave = jest.fn();
  const onClose = jest.fn();
  const view = render(<RestTimerSheet name="Press" seconds={30} isSuperset={false} onSave={onSave} onClose={onClose} />);
  fireEvent.press(view.getByLabelText("Decrease rest by 15 seconds"));
  fireEvent.press(view.getByLabelText("Decrease rest by 15 seconds"));
  expect(view.getByText("0:15")).toBeTruthy();
  fireEvent.press(view.getByRole("button", { name: "Close" }));
  expect(onSave).not.toHaveBeenCalled();
  expect(onClose).toHaveBeenCalledTimes(1);
});

it("clears configured superset rest", () => {
  const onSave = jest.fn();
  const view = render(<RestTimerSheet name="Superset A" seconds={90} isSuperset onSave={onSave} onClose={jest.fn()} />);
  expect(view.getByText("Configure rest between rounds.")).toBeTruthy();
  fireEvent.press(view.getByText("CLEAR REST TIMER"));
  expect(onSave).toHaveBeenCalledWith(undefined);
});

it("renders only configured display-only labels", () => {
  const view = render(<RestTimerLabel />);
  expect(view.toJSON()).toBeNull();
  view.rerender(<RestTimerLabel seconds={90} isSuperset />);
  expect(view.getByText("Rest between rounds: 1:30")).toBeTruthy();
  expect(view.queryByRole("button")).toBeNull();
});

// Match the safe-area context provided by the app root.
jest.mock("react-native-safe-area-context", () => ({
  ...jest.requireActual("react-native-safe-area-context"),
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 34, left: 0 }),
}));

it("starts a manual countdown without offering configuration clearing", () => {
  const onSave = jest.fn();
  const view = render(<RestTimerSheet mode="manual" name="Manual timer" seconds={90} isSuperset={false} onSave={onSave} onClose={jest.fn()} />);
  expect(view.queryByText("SAVE REST TIMER")).toBeNull();
  expect(view.queryByText("CLEAR REST TIMER")).toBeNull();
  fireEvent.press(view.getByText("START TIMER"));
  expect(onSave).toHaveBeenCalledWith(90);
});

jest.mock("@expo/vector-icons", () => ({ MaterialIcons: "MaterialIcons", MaterialCommunityIcons: "MaterialCommunityIcons" }));
