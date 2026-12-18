import CrewLeaderboardScreen from "@/app/(protected)/(tabs)/(feed)/crews/[id]/leaderboard";
import CrewLeaderboardLink from "@/components/crews/CrewLeaderboardLink";
import type { CrewMemberDetails } from "@builtmode/shared";
import { fireEvent, render, screen } from "@testing-library/react-native";
import React from "react";

const mockPush = jest.fn();
const mockUseQuery = jest.fn();

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: mockPush, back: jest.fn() }),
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
jest.mock("@/components/ui/Avatar", () => () => null);
jest.mock("@expo/vector-icons", () => ({ FontAwesome6: "FontAwesome6" }));

const member = (overrides: Partial<CrewMemberDetails>) =>
  ({ isDeloadWeek: false, streakWeeks: 0, avatarUrl: null, ...overrides }) as CrewMemberDetails;
const members = [
  member({ uid: "norman", displayName: "Norman", modeScore: 78, streakWeeks: 6 }),
  member({ uid: "andre", displayName: "Andre", modeScore: 63, isDeloadWeek: true }),
  member({ uid: "dante", displayName: "Dante", modeScore: null }),
];

beforeEach(() => jest.clearAllMocks());

test("lists ranked members by score and practice members as not ranked", () => {
  mockUseQuery.mockReturnValue({ data: { name: "The Iron Crew", members }, isLoading: false, error: null, refetch: jest.fn() });
  render(<CrewLeaderboardScreen />);
  expect(screen.getByLabelText("Rank 1, Norman, Mode Score 78, 6-week streak")).toBeTruthy();
  expect(screen.getByLabelText("Rank 2, Andre, Mode Score 63, No current streak")).toBeTruthy();
  expect(screen.getByLabelText("Dante, not ranked yet, Practice week")).toBeTruthy();
  expect(screen.getByText("YOU")).toBeTruthy();
  expect(screen.getByText("DELOAD")).toBeTruthy();

  fireEvent.press(screen.getByLabelText(/^Rank 1/));
  expect(mockPush).toHaveBeenLastCalledWith("/(friendProfile)/norman");
  fireEvent.press(screen.getByLabelText(/^Rank 2/));
  expect(mockPush).toHaveBeenLastCalledWith("/(profile)/profile");
});

test("shows a message when the crew can't be loaded", () => {
  mockUseQuery.mockReturnValue({ data: undefined, isLoading: false, error: new Error("gone"), refetch: jest.fn() });
  render(<CrewLeaderboardScreen />);
  expect(screen.getByText("This crew is no longer available.")).toBeTruthy();
});

test("the Crew Details row shows the viewer's place and opens the leaderboard", () => {
  const onPress = jest.fn();
  const { rerender } = render(<CrewLeaderboardLink members={members} viewerUid="andre" onPress={onPress} />);
  fireEvent.press(screen.getByText("You're 2nd of 2"));
  expect(onPress).toHaveBeenCalled();

  rerender(<CrewLeaderboardLink members={members} viewerUid="dante" onPress={onPress} />);
  expect(screen.getByText("You'll be ranked after your practice week")).toBeTruthy();
});
