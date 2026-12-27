import RepRangeSheet from "@/components/workout/RepRangeSheet";
import { fireEvent, render } from "@testing-library/react-native";
import React from "react";

jest.mock("react-native-safe-area-context", () => ({
  ...jest.requireActual("react-native-safe-area-context"),
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 34, left: 0 }),
}));

const renderSheet = (repRange?: { min: number; max: number }) => {
  const onSave = jest.fn();
  const onClose = jest.fn();
  const view = render(
    <RepRangeSheet exerciseName="Bench Press" repRange={repRange} onSave={onSave} onClose={onClose} />,
  );
  return { view, onSave, onClose };
};

test("starts at 8–12 and saves an adjusted preset", () => {
  const { view, onSave, onClose } = renderSheet();
  expect(view.getByLabelText("Aim for 8 to 12 reps").props.accessibilityState).toEqual({ selected: true });
  fireEvent.press(view.getByLabelText("Aim for 6 to 8 reps"));
  fireEvent.press(view.getByLabelText("Increase highest reps"));
  expect(onSave).not.toHaveBeenCalled();
  fireEvent.press(view.getByText("SAVE REP RANGE"));
  expect(onSave).toHaveBeenCalledWith({ min: 6, max: 9 });
  expect(onClose).toHaveBeenCalledTimes(1);
});

test("moving one end past the other keeps the range valid", () => {
  const { view, onSave } = renderSheet({ min: 5, max: 5 });
  fireEvent.press(view.getByLabelText("Increase lowest reps"));
  fireEvent.press(view.getByText("SAVE REP RANGE"));
  expect(onSave).toHaveBeenLastCalledWith({ min: 6, max: 6 });
  fireEvent.press(view.getByLabelText("Decrease highest reps"));
  fireEvent.press(view.getByText("SAVE REP RANGE"));
  expect(onSave).toHaveBeenLastCalledWith({ min: 5, max: 5 });
});

test("offers to clear only a saved range", () => {
  expect(renderSheet().view.queryByText("CLEAR REP RANGE")).toBeNull();
  const { view, onSave } = renderSheet({ min: 8, max: 12 });
  fireEvent.press(view.getByText("CLEAR REP RANGE"));
  expect(onSave).toHaveBeenCalledWith(undefined);
});
