import NewRecordsSection from "@/components/workout/NewRecordsSection";
import { fireEvent, render, screen } from "@testing-library/react-native";
import React from "react";

const mockPush = jest.fn();

jest.mock("expo-router", () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock("@/components/themed-text", () => {
  const { Text } = require("react-native");
  return { ThemedText: ({ children, ...props }: any) => <Text {...props}>{children}</Text> };
});
jest.mock("@expo/vector-icons", () => ({ FontAwesome6: () => null }));

const KG_PER_LB = 0.45359237;
const squat = (recordType: "maxWeight" | "bestSet") => ({
  exerciseId: "back-squat",
  name: "Back Squat",
  recordType,
  record: { score: 295 * KG_PER_LB, set: { id: "s1", weight: 295, reps: 3 }, units: "lbs" as const },
});

beforeEach(() => jest.clearAllMocks());

test("is hidden when the workout set no PRs", () => {
  render(<NewRecordsSection newRecords={[]} />);
  expect(screen.queryByText("NEW PERSONAL RECORDS")).toBeNull();
});

test("shows one card per exercise with a row per record and opens its PR screen", () => {
  render(<NewRecordsSection newRecords={[squat("maxWeight"), squat("bestSet")]} />);

  expect(screen.getByText("2")).toBeTruthy();
  expect(screen.getAllByText("Back Squat")).toHaveLength(1);
  expect(screen.getByText("BEST SET")).toBeTruthy();
  expect(screen.getByText("MAX WEIGHT")).toBeTruthy();

  fireEvent.press(screen.getByLabelText("View Back Squat records"));
  expect(mockPush).toHaveBeenCalledWith({
    pathname: "/exercise/[exerciseId]",
    params: { exerciseId: "back-squat", name: "Back Squat" },
  });
});
