import CrewPledgesCard from "@/components/crews/CrewPledgesCard";
import type { CrewDetails, CrewPledge } from "@builtmode/shared";
import { fireEvent, render, screen } from "@testing-library/react-native";
import React from "react";

jest.mock("@expo/vector-icons", () => ({ FontAwesome6: "FontAwesome6" }));

const onOpen = jest.fn();
const pledge = (change: Partial<CrewPledge> = {}): CrewPledge => ({
  pledgeId: change.uid ?? "norman", uid: "norman", exercises: [{ exerciseId: "back-squat", name: "Back Squat", metricType: "weight_reps" }],
  minimum: null, timesPerWeek: 2, weeks: 4, startWeekId: "2026-12-21", weekNumber: 2, daysThisWeek: 1,
  weeksCounted: 1, weeksKept: 1, isFinished: false, ...change,
});
const showCard = (pledges?: CrewPledge[]) =>
  render(<CrewPledgesCard details={{ pledges } as CrewDetails} viewerUid="norman" onOpen={onOpen} />);

test("invites the viewer to make one, and says when others have", () => {
  showCard([]);
  fireEvent.press(screen.getByText("Make your crew a promise"));
  expect(onOpen).toHaveBeenCalled();
  showCard([pledge({ uid: "dante" })]);
  expect(screen.getByText("1 crew member has a pledge")).toBeTruthy();
  showCard([pledge({ isFinished: true })]);
  expect(screen.getByText("Make your crew a promise")).toBeTruthy();
});

test("still works before the server sends pledges", () => {
  showCard(undefined);
  expect(screen.getByText("Make your crew a promise")).toBeTruthy();
});

test("shows the viewer's progress", () => {
  showCard([pledge()]);
  expect(screen.getByText("Back Squat")).toBeTruthy();
  expect(screen.getByText("2 times a week")).toBeTruthy();
  expect(screen.getByText("1 of 2 this week")).toBeTruthy();
  expect(screen.getByText("Week 2 of 4")).toBeTruthy();
  expect(screen.getByText("1 of 1 week kept")).toBeTruthy();
});

test("shows when it starts instead of progress", () => {
  showCard([pledge({ weekNumber: 0, weeksCounted: 0, weeksKept: 0 })]);
  expect(screen.getByText("Starts Monday, Dec 21")).toBeTruthy();
  expect(screen.queryByText(/this week|kept/)).toBeNull();
});
