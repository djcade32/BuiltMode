import SessionVolumeChart from "@/components/exercises/SessionVolumeChart";
import { fireEvent, render, screen } from "@testing-library/react-native";
import React from "react";

const today = new Date(2026, 11, 15);
const points = [
  { sessionId: "s1", date: new Date(2026, 11, 2), value: 9800 },
  { sessionId: "s2", date: new Date(2026, 11, 9), value: 12600 },
];

test("shows the latest workout's volume until a bar is tapped", () => {
  render(<SessionVolumeChart points={points} unit="lbs" color="#C6A34A" today={today} />);
  // Bars are drawn once the chart knows its width.
  fireEvent(screen.getByTestId("volume-chart"), "layout", { nativeEvent: { layout: { width: 300 } } });
  expect(screen.getByText("12.6k lbs")).toBeTruthy();

  fireEvent.press(screen.getByLabelText("Dec 2, 9,800 lbs"));
  expect(screen.getByText("9,800 lbs")).toBeTruthy();
  expect(screen.queryByText("12.6k lbs")).toBeNull();
});
