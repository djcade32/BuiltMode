import { fireEvent, render, screen } from "@testing-library/react-native";
import React from "react";
import CrewMemberRow, { getMemberWeekNote } from "@/components/crews/CrewMemberRow";
import type { CrewMemberDetails } from "@builtmode/shared";

jest.mock("@/components/themed-text", () => ({ ThemedText: jest.requireActual("react-native").Text }));
jest.mock("@/components/ui/Avatar", () => () => null);
jest.mock("@/components/ui/DropdownMenu", () => () => null);
jest.mock("@expo/vector-icons", () => ({ FontAwesome6: "FontAwesome6", MaterialIcons: "MaterialIcons" }));

const member = (overrides: Partial<CrewMemberDetails> = {}): CrewMemberDetails => ({
  uid: "james", displayName: "James Wilson", username: "james", avatarUrl: null, role: "member", joinedAtMs: 0,
  weeklyTargetDays: 5, activeDays: 4, metTarget: false, isDeloadWeek: false, isPracticeWeek: false,
  modeScore: 70, streakWeeks: 3, canNudge: false, nudgedByMe: false, ...overrides,
});

test.each([
  [member(), "1 training day remaining"],
  [member({ activeDays: 2 }), "3 training days remaining"],
  [member({ activeDays: 5, metTarget: true }), "Target met"],
  [member({ isDeloadWeek: true }), "Deload week · not counted"],
  [member({ isPracticeWeek: true }), "Practice week · not counted"],
])("describes the member's week", (week, note) => {
  expect(getMemberWeekNote(week)).toBe(note);
});

test("shows the days and a nudge button that nudges the member", () => {
  const onNudge = jest.fn();
  render(<CrewMemberRow member={member({ canNudge: true })} onPress={jest.fn()} onNudge={onNudge} />);
  expect(screen.getByText("4 of 5 training days")).toBeTruthy();
  fireEvent.press(screen.getByRole("button", { name: "Nudge James Wilson" }));
  expect(onNudge).toHaveBeenCalled();
});

test("shows Nudged instead of the button once the viewer has nudged this week", () => {
  render(<CrewMemberRow member={member({ nudgedByMe: true })} onPress={jest.fn()} onNudge={jest.fn()} />);
  expect(screen.queryByRole("button", { name: "Nudge James Wilson" })).toBeNull();
  expect(screen.getByText("NUDGED")).toBeTruthy();
});

test("has no nudge button when the member can't be nudged", () => {
  render(<CrewMemberRow member={member({ metTarget: true, activeDays: 5 })} onPress={jest.fn()} onNudge={jest.fn()} />);
  expect(screen.queryByText("NUDGE")).toBeNull();
  expect(screen.queryByText("NUDGED")).toBeNull();
});
