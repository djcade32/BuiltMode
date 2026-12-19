import CrewMilestonesScreen from "@/app/(protected)/(tabs)/(feed)/crews/[id]/milestones";
import { fireEvent, render, screen } from "@testing-library/react-native";
import React from "react";

const mockUseQuery = jest.fn();

jest.mock("expo-router", () => ({
  useRouter: () => ({ back: jest.fn() }),
  useLocalSearchParams: () => ({ id: "iron-crew" }),
}));
jest.mock("@/hooks/useQuery", () => ({ useQuery: (...args: unknown[]) => mockUseQuery(...args) }));
jest.mock("@/hooks/crews/useMyCrews", () => ({ crewQueryKeys: { details: (id: string) => ["crew-details", id] } }));
jest.mock("@/services/crew-service", () => ({
  getCrewDetails: jest.fn(),
  getCrewErrorMessage: (_error: unknown, fallback: string) => fallback,
}));
jest.mock("@/stores/user-store", () => ({
  useUserStore: (selector: (state: unknown) => unknown) => selector({ user: { uid: "andre" } }),
}));
jest.mock("@/components/themed-text", () => ({ ThemedText: jest.requireActual("react-native").Text }));
jest.mock("@/components/ui/AppBottomSheet", () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("@gorhom/bottom-sheet", () => ({ BottomSheetScrollView: jest.requireActual("react-native").View }));
jest.mock("@expo/vector-icons", () => ({ FontAwesome6: "FontAwesome6" }));

const showCrew = (earned: object[]) => {
  mockUseQuery.mockReturnValue({
    data: { name: "The Iron Crew", summary: { streakWeeks: 3 }, milestones: { fullWeeks: 12, targetsMet: 68, earned } },
    isLoading: false, error: null, refetch: jest.fn(),
  });
  render(<CrewMilestonesScreen />);
};

test("shows the next goals and earned milestones, newest first", () => {
  showCrew([
    { type: "targets_met", threshold: 25, weekId: "2026-09-21", earnedAtMs: new Date(2026, 8, 28).getTime() },
    { type: "full_weeks", threshold: 10, weekId: "2026-11-23", earnedAtMs: new Date(2026, 10, 30).getTime() },
  ]);
  expect(screen.getByLabelText("4-Week Crew Streak, 3 of 4, 1 week to go")).toBeTruthy();
  expect(screen.getByLabelText("100 Targets Met, 68 of 100, 32 targets to go")).toBeTruthy();
  expect(screen.getAllByText(/2026$/).map((date) => date.props.children)).toEqual(["Nov 30, 2026", "Sep 28, 2026"]);
});

test("the info button explains each milestone", () => {
  showCrew([]);
  expect(screen.getByText("Your crew's first milestone will show up here.")).toBeTruthy();
  expect(screen.queryByText("Crew Streak")).toBeNull();

  fireEvent.press(screen.getByLabelText("How milestones work"));
  expect(screen.getByText("Weeks in a row that everyone met their target. A miss starts it over.")).toBeTruthy();
  expect(screen.getByText("All the weeks that everyone met their target. A miss never takes these away.")).toBeTruthy();
  expect(screen.getByText("Every weekly target a member has met, added up across the crew.")).toBeTruthy();
});

test("shows a message when the crew can't be loaded", () => {
  mockUseQuery.mockReturnValue({ data: undefined, isLoading: false, error: new Error("gone"), refetch: jest.fn() });
  render(<CrewMilestonesScreen />);
  expect(screen.getByText("This crew is no longer available.")).toBeTruthy();
});
