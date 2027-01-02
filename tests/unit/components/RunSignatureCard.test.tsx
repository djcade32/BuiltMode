import RunSignatureCard, { getBarHeight } from "@/components/workout/RunSignatureCard";
import { render } from "@testing-library/react-native";
import React from "react";

const run = {
  distance: "3.11",
  unit: "MILES",
  stats: [{ label: "PACE /MI", value: "8:12" }, { label: "TIME", value: "25:31" }],
  paceSignature: Array(40).fill(1),
};
const week = { kind: "official" as const, activeDays: 4, targetDays: 5, streakWeeks: 0, weekId: "2026-12-28" };

test.each([false, true])("shows the run, the week and the handle (see-through: %s)", (isSeeThrough) => {
  const view = render(<RunSignatureCard run={run} week={week} handle="@runner" isSeeThrough={isSeeThrough} />);
  for (const text of ["3.11", "MILES", "8:12", "PACE /MI", "25:31", "/5", "THIS WEEK", "@runner"]) {
    expect(view.getByText(text)).toBeTruthy();
  }
  expect(view.getByLabelText("BuiltMode")).toBeTruthy();
  expect(view.queryByText(/outdoor/i)).toBeNull();
});

test("leaves out the week during a practice week", () => {
  const view = render(<RunSignatureCard run={run} week={{ kind: "practice" }} />);
  expect(view.queryByText("THIS WEEK")).toBeNull();
});

test("a steady run looks steady, and a walk break stands out", () => {
  const average = getBarHeight(1);
  expect(Math.abs(getBarHeight(1.03) - average) / average).toBeLessThan(0.1);
  expect(getBarHeight(0.5)).toBeLessThan(average * 0.2);
  // A GPS jump can't make a bar taller than the chart.
  expect(getBarHeight(5)).toBe(getBarHeight(2));
});
