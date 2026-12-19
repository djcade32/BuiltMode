import CrewWorkoutCard from "@/components/crews/CrewWorkoutCard";
import type { CrewDetails } from "@builtmode/shared";
import { fireEvent, render, screen } from "@testing-library/react-native";
import React from "react";

jest.mock("@expo/vector-icons", () => ({ FontAwesome6: "FontAwesome6" }));

const onOpen = jest.fn();
const onPick = jest.fn();
const onStart = jest.fn();

const showCard = (viewerUid: string, crewWorkout: object | null) => render(
  <CrewWorkoutCard
    details={{ ownerUid: "norman", members: [{ uid: "norman" }, { uid: "dante" }], crewWorkout } as unknown as CrewDetails}
    viewerUid={viewerUid}
    onOpen={onOpen}
    onPick={onPick}
    onStart={onStart}
  />,
);
const workout = { name: "Leg Day", exercises: [{}, {}], completions: [{ uid: "dante" }] };

test("only the owner is asked to pick a workout", () => {
  const { toJSON } = showCard("dante", null);
  expect(toJSON()).toBeNull();

  showCard("norman", null);
  fireEvent.press(screen.getByLabelText("Crew Workout, Pick this week's workout"));
  expect(onPick).toHaveBeenCalled();
});

test("shows the workout, and lets someone who hasn't done it start", () => {
  showCard("norman", workout);
  fireEvent.press(screen.getByLabelText("Crew workout, Leg Day, 2 exercises, 1 of 2 done"));
  expect(onOpen).toHaveBeenCalled();
  fireEvent.press(screen.getByText("START WORKOUT"));
  expect(onStart).toHaveBeenCalled();
});

test("someone who finished sees that instead of the start button", () => {
  showCard("dante", workout);
  expect(screen.getByText("You finished it")).toBeTruthy();
  expect(screen.queryByText("START WORKOUT")).toBeNull();
});
