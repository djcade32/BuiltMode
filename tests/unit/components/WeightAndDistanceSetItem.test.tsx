import React from "react";
import { fireEvent, render } from "@testing-library/react-native";
import WeightAndDistanceSetItem from "@/components/workout/exerciseSetItems/WeightAndDistanceSetItem";
import { makeExercise } from "../../test-utils/workout-fixtures";

const sledPush = makeExercise({ id: "sled", name: "Sled Push", metricType: "weight_distance", units: "kg",
  distanceUnit: "m", sets: [{ id: "s1", weight: 100, distanceMiles: 20 }] });

test("shows weight and distance in the exercise's units and saves decimal edits", () => {
  const edit = jest.fn();
  const view = render(<WeightAndDistanceSetItem exerciseId="sled" exercise={sledPush} set={sledPush.sets[0]}
    setIndex={1} onEditSet={edit} cascade={false} />);

  expect(view.getByText("kg")).toBeTruthy();
  expect(view.getByText("m")).toBeTruthy();
  fireEvent.changeText(view.getByDisplayValue("20"), "22.5");
  expect(edit).toHaveBeenLastCalledWith("sled", "s1", { id: "s1", weight: 100, distanceMiles: 22.5 });
  fireEvent.changeText(view.getByDisplayValue("100"), "102.5");
  expect(edit).toHaveBeenLastCalledWith("sled", "s1", { id: "s1", weight: 102.5, distanceMiles: 20 });
});

test("a new set fills in the weight and distance of the set above", () => {
  const exercise = { ...sledPush, sets: [...sledPush.sets, { id: "s2" }] };
  const edit = jest.fn();
  render(<WeightAndDistanceSetItem exerciseId="sled" exercise={exercise} set={exercise.sets[1]}
    setIndex={2} onEditSet={edit} />);
  expect(edit).toHaveBeenCalledWith("sled", "s2", { id: "s2", weight: 100, distanceMiles: 20 });
});

test("shows its label and units in the template builder, but leaves them to the card in a workout", () => {
  const props = { exerciseId: "sled", exercise: sledPush, set: sledPush.sets[0], setIndex: 1, onEditSet: jest.fn() };
  const view = render(<WeightAndDistanceSetItem {...props} />);
  expect(view.getByText(/SET/)).toBeTruthy();
  expect(view.getByText("kg")).toBeTruthy();

  view.rerender(<WeightAndDistanceSetItem {...props} usedForBuilding={false} />);
  expect(view.queryByText(/SET/)).toBeNull();
  expect(view.queryByText("kg")).toBeNull();
  expect(view.getByDisplayValue("100")).toBeTruthy();
});
