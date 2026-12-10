import React from "react";
import { fireEvent, render } from "@testing-library/react-native";
import ChangeExerciseUnitSheet from "@/components/workout/ChangeExerciseUnitSheet";
import ChangeMetricTypeSheet from "@/components/workout/ChangeMetricTypeSheet";

test("the metric sheet offers only allowed metrics", () => {
  const select = jest.fn();
  const view = render(<ChangeMetricTypeSheet visible exerciseName="Sled Push" currentMetricType="weight_distance"
    allowedMetricTypes={["weight_distance", "distance", "duration"]} onClose={jest.fn()} onSelectMetricType={select} />);

  expect(view.getByText("Weight + Distance")).toBeTruthy();
  expect(view.getByText("Distance")).toBeTruthy();
  expect(view.queryByText("Weight + Reps")).toBeNull();
  expect(view.queryByText("Reps Only")).toBeNull();
  fireEvent.press(view.getByText("Duration"));
  expect(select).toHaveBeenCalledWith("duration");
});

test("the metric sheet still shows a current metric that is no longer allowed", () => {
  const view = render(<ChangeMetricTypeSheet visible exerciseName="Bench Press" currentMetricType="distance"
    allowedMetricTypes={["weight_reps"]} onClose={jest.fn()} onSelectMetricType={jest.fn()} />);
  expect(view.getByText("Distance")).toBeTruthy();
  expect(view.getByText("Weight + Reps")).toBeTruthy();
  expect(view.queryByText("Duration")).toBeNull();
});

test("the unit sheet shows weight and distance sections for weight + distance", () => {
  const select = jest.fn();
  const view = render(<ChangeExerciseUnitSheet visible exerciseName="Sled Push" metricType="weight_distance"
    currentUnit="lbs" currentDistanceUnit="yd" onClose={jest.fn()} onSelectUnit={select} />);

  expect(view.getByText("WEIGHT")).toBeTruthy();
  expect(view.getByText("DISTANCE")).toBeTruthy();
  expect(view.getByText("Kilograms")).toBeTruthy();
  fireEvent.press(view.getByText("Meters"));
  expect(select).toHaveBeenCalledWith("m");
});

test("the unit sheet has no section titles for single-unit metrics", () => {
  const view = render(<ChangeExerciseUnitSheet visible exerciseName="Bench Press" metricType="weight_reps"
    currentUnit="lbs" onClose={jest.fn()} onSelectUnit={jest.fn()} />);
  expect(view.queryByText("WEIGHT")).toBeNull();
  expect(view.queryByText("Meters")).toBeNull();
});
