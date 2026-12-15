import RecordProgressChart from "@/components/exercises/RecordProgressChart";
import { fireEvent, render, screen } from "@testing-library/react-native";
import React from "react";

const today = new Date(2026, 11, 15);
// Placed by date: Nov 1 sits at the left edge and Dec 9 near the right.
const points = [
  { date: new Date(2026, 10, 1), value: 225 },
  { date: new Date(2026, 10, 20), value: 245 },
  { date: new Date(2026, 11, 9), value: 263 },
];
const formatValue = (value: number, withUnit: boolean) => `${value}${withUnit ? " lbs" : ""}`;

const renderChart = () => {
  render(<RecordProgressChart points={points} color="#C6A34A" formatValue={formatValue} today={today} />);
  fireEvent(screen.getByTestId("record-chart"), "layout", { nativeEvent: { layout: { width: 300 } } });
  return screen.getByLabelText(/^Personal records over time/);
};

test("nothing is read out until the chart is tapped", () => {
  renderChart();
  expect(screen.queryByText(/ · /)).toBeNull();
});

test("tapping shows the PR nearest the tap, even between dots", () => {
  const chart = renderChart();
  // Close to the left edge, where the first PR is.
  fireEvent.press(chart, { nativeEvent: { locationX: 45 } });
  expect(screen.getByText("Nov 1 · 225 lbs")).toBeTruthy();

  // Past the last PR, the line runs on to today; the last PR is still the nearest.
  fireEvent.press(chart, { nativeEvent: { locationX: 290 } });
  expect(screen.getByText("Dec 9 · 263 lbs")).toBeTruthy();
});
