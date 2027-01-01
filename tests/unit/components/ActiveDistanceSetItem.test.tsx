import ActiveDistanceSetItem from "@/components/workout/exerciseSetItems/ActiveDistanceSetItem";
import SetCheckmark from "@/components/workout/SetCheckmark";
import type { ExerciseSet } from "@/packages/shared/src";
import { fireEvent, render, screen } from "@testing-library/react-native";
import React, { useState } from "react";
import { makeExercise } from "../../test-utils/workout-fixtures";

jest.mock("@expo/vector-icons", () => ({ Feather: "Feather", MaterialIcons: "MaterialIcons" }));

const onEdit = jest.fn();
const onUseLastSet = jest.fn();

/** Keeps each edit, like the workout store does. */
const Attempt = ({ set: startingSet, ...props }: { set: ExerciseSet } & Partial<React.ComponentProps<typeof ActiveDistanceSetItem>>) => {
  const [set, setSet] = useState(startingSet);
  return (
    <ActiveDistanceSetItem exercise={makeExercise({ id: "run", metricType: "distance", units: "mi", sets: [set] })} set={set}
      setNumber={1} isActive isCompleted={false} lastSet={null}
      onEditSet={(_exerciseId, _setId, edited) => { onEdit(edited); setSet(edited); }} {...props} />
  );
};

beforeEach(() => jest.clearAllMocks());

test("time can be typed one digit at a time, and deleted again", () => {
  render(<Attempt set={{ id: "1", distanceMiles: 2 }} />);
  const time = () => screen.getByLabelText("Attempt 1 time");

  // The keyboard adds each digit to the end of what is shown.
  for (const digit of "1730") fireEvent.changeText(time(), `${time().props.value}${digit}`);
  expect(time().props.value).toBe("17:30");
  expect(onEdit).toHaveBeenLastCalledWith({ id: "1", distanceMiles: 2, durationSec: 1050 });
  expect(screen.getByText("8:45 /mi")).toBeTruthy();

  fireEvent.changeText(time(), "");
  expect(onEdit).toHaveBeenLastCalledWith({ id: "1", distanceMiles: 2 });
  expect(onEdit.mock.lastCall![0]).not.toHaveProperty("durationSec");
  expect(screen.queryByText("Pace")).toBeNull();
});

test("keeps a decimal point while typing and accepts runs over an hour", () => {
  render(<Attempt set={{ id: "1" }} />);
  const distance = screen.getByLabelText("Attempt 1 distance in mi");
  fireEvent.changeText(distance, "13.");
  expect(distance.props.value).toBe("13.");
  fireEvent.changeText(distance, "13.1");
  fireEvent.changeText(screen.getByLabelText("Attempt 1 time"), "14530");
  expect(onEdit).toHaveBeenLastCalledWith({ id: "1", distanceMiles: 13.1, durationSec: 6330 });
});

test("another attempt is one line until tapped", () => {
  render(<Attempt set={{ id: "1", distanceMiles: 2, durationSec: 1064 }} isActive={false} isCompleted />);
  expect(screen.UNSAFE_getByType(SetCheckmark)).toBeTruthy();
  expect(screen.queryByLabelText("Attempt 1 time")).toBeNull();
  fireEvent.press(screen.getByLabelText("Attempt 1, completed: 2 mi in 17:44, 8:52 /mi"));
  expect(screen.getByLabelText("Attempt 1 time")).toBeTruthy();
  fireEvent.press(screen.getByLabelText("Close attempt 1"));
  expect(screen.getByText("2 mi in 17:44")).toBeTruthy();
});

test("last time can be reused for the current attempt but not a completed one", () => {
  const lastSet = { date: "Dec 19", summary: "2 mi in 18:20", shortSummary: "2", values: { distanceMiles: 2 } };
  const view = render(<Attempt set={{ id: "1" }} lastSet={lastSet} onUseLastSet={onUseLastSet} />);
  fireEvent.press(screen.getByLabelText("Last time, Dec 19: 2 mi in 18:20"));
  expect(onUseLastSet).toHaveBeenCalledTimes(1);
  view.rerender(<Attempt set={{ id: "1" }} lastSet={lastSet} onUseLastSet={onUseLastSet} isCompleted />);
  fireEvent.press(screen.getByLabelText("Last time, Dec 19: 2 mi in 18:20"));
  expect(onUseLastSet).toHaveBeenCalledTimes(1);
});
