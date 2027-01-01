import React from "react";
import { render } from "@testing-library/react-native";
import StickerShareCard, { formatStickerStats } from "@/components/workout/StickerShareCard";

const stats = [
  { label: "Time", value: "52", unit: "min" },
  { label: "Volume", value: "18,180", unit: "lbs" },
  { label: "Sets", value: "16" },
];
const officialWeek = { kind: "official" as const, activeDays: 1, targetDays: 5, streakWeeks: 0, weekId: "2026-12-14" };
const data = {
  title: "Upper Body",
  stats,
  rows: [{ id: "a", name: "Bench Press", setCount: 4, isPR: false }],
  moreCount: 0,
  dateLine: "Wednesday, Dec 16 · 11:09 AM",
  week: officialWeek,
  handle: "@lifter",
};

test("leads with the week, then the workout, logo and handle", () => {
  const view = render(<StickerShareCard data={data} />);
  expect(view.getByText("WEEKLY TARGET")).toBeTruthy();
  expect(view.getByText("/5")).toBeTruthy();
  expect(view.getByText("UPPER BODY")).toBeTruthy();
  expect(view.getByText("52 min · 18,180 lbs · 16 sets")).toBeTruthy();
  expect(view.getByLabelText("BuiltMode")).toBeTruthy();
  expect(view.getByText("@lifter")).toBeTruthy();
  expect(view.queryByText(/Bench Press/)).toBeNull();
  expect(view.queryByText(/Wednesday/)).toBeNull();
});

test("says when the target is met and shows the streak", () => {
  const week = { ...officialWeek, activeDays: 5, streakWeeks: 6 };
  const view = render(<StickerShareCard data={{ ...data, week }} />);
  expect(view.getByText("TARGET MET")).toBeTruthy();
  expect(view.getByText("6-WEEK STREAK")).toBeTruthy();
});

test("shows a practice week without a count", () => {
  const view = render(<StickerShareCard data={{ ...data, week: { kind: "practice" } }} />);
  expect(view.getByText("PRACTICE WEEK")).toBeTruthy();
  expect(view.queryByText("/5")).toBeNull();
});

test("formats stats without a unit by their label", () => {
  expect(formatStickerStats(stats)).toBe("52 min · 18,180 lbs · 16 sets");
});
