import CrewProgressScreen from "@/app/(protected)/(tabs)/(feed)/crews/[id]/progress";
import type { CrewProgress } from "@builtmode/shared";
import { fireEvent, render, screen } from "@testing-library/react-native";
import React from "react";

const mockUseQuery = jest.fn();

jest.mock("expo-router", () => ({
  useRouter: () => ({ back: jest.fn() }),
  useLocalSearchParams: () => ({ id: "iron-crew" }),
}));
jest.mock("@/hooks/useQuery", () => ({ useQuery: (...args: unknown[]) => mockUseQuery(...args) }));
jest.mock("@/hooks/crews/useMyCrews", () => ({ crewQueryKeys: { progress: (id: string) => ["crew-progress", id] } }));
jest.mock("@/services/crew-service", () => ({
  getCrewProgress: jest.fn(),
  getCrewErrorMessage: (_error: unknown, fallback: string) => fallback,
}));
jest.mock("@/stores/user-store", () => ({
  useUserStore: (selector: (state: unknown) => unknown) => selector({ user: { uid: "norman" } }),
}));
jest.mock("@/components/themed-text", () => ({ ThemedText: jest.requireActual("react-native").Text }));
jest.mock("@expo/vector-icons", () => ({ FontAwesome6: "FontAwesome6" }));

const progress: CrewProgress = {
  name: "The Iron Crew",
  members: [{ uid: "norman", displayName: "Norman" }, { uid: "dante", displayName: "Dante" }],
  weeks: [
    { weekId: "2026-11-30", statuses: { norman: "met", dante: "missed" }, summary: { membersCounted: 2, membersMetTarget: 1 } },
    { weekId: "2026-12-07", statuses: { norman: "met", dante: "met" }, summary: { membersCounted: 2, membersMetTarget: 2 } },
  ],
};
const showQuery = (result: object) =>
  mockUseQuery.mockReturnValue({ data: undefined, isLoading: false, error: null, refetch: jest.fn(), ...result });

test("shows the totals, and the numbers behind a tapped bar until the range changes", () => {
  showQuery({ data: progress });
  render(<CrewProgressScreen />);
  expect(screen.getByText("75%")).toBeTruthy();
  expect(screen.getByText("Week by Week")).toBeTruthy();
  expect(screen.getByText("Dante")).toBeTruthy();

  fireEvent.press(screen.getByLabelText("Week of Nov 30 · 1 of 2 met target"));
  expect(screen.getByText("Week of Nov 30 · 1 of 2 met target")).toBeTruthy();
  fireEvent.press(screen.getByText("4W"));
  expect(screen.getByText("Tap a bar for details")).toBeTruthy();
});

test("explains when the first week isn't finished yet", () => {
  showQuery({ data: { ...progress, weeks: [] } });
  render(<CrewProgressScreen />);
  expect(screen.getByText("Your crew's first week will show up here once it's finished.")).toBeTruthy();
});

test("shows a message when the crew can't be loaded", () => {
  showQuery({ error: new Error("gone") });
  render(<CrewProgressScreen />);
  expect(screen.getByText("This crew is no longer available.")).toBeTruthy();
});
