import RecentFriendActivityWidget from "@/components/home/RecentFriendActivityWidget";
import { useUserFeedInfinite } from "@/hooks/social/useUserFeedInfinite";
import { render, screen } from "@testing-library/react-native";
import React from "react";

jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock("@/hooks/social/useUserFeedInfinite", () => ({ useUserFeedInfinite: jest.fn() }));
jest.mock("@/stores/user-store", () => ({ useUserStore: () => ({ user: { uid: "norman" } }) }));
jest.mock("@/components/themed-text", () => ({ ThemedText: jest.requireActual("react-native").Text }));
jest.mock("@/components/ui/Avatar", () => () => null);
jest.mock("@expo/vector-icons", () => ({ FontAwesome5: "FontAwesome5", FontAwesome6: "FontAwesome6" }));

const item = (feedItemId: string, type: string, actorDisplayName: string) => ({
  feedItemId, type, actorDisplayName, actorUid: feedItemId, actorUsername: "user", workoutName: "Upper Body",
  exerciseCount: 6, completedAt: { seconds: 1, nanoseconds: 0 },
});
const fetchNextPage = jest.fn();
const showFeed = (...pages: object[][]) => jest.mocked(useUserFeedInfinite).mockReturnValue({
  data: { pages: pages.map((items) => ({ items })) }, isLoading: false, error: null, hasNextPage: true, fetchNextPage, refetch: jest.fn(),
} as any);

beforeEach(() => jest.clearAllMocks());

test("shows friends' workouts, not milestones", () => {
  showFeed([
    item("crew", "crew_milestone", "The Iron Crew"),
    item("dante", "week_streak_milestone", "Dante"),
    item("andre", "workout_completed", "Andre"),
  ]);
  render(<RecentFriendActivityWidget />);
  expect(screen.getByText("Andre")).toBeTruthy();
  expect(screen.queryByText("The Iron Crew")).toBeNull();
  expect(screen.queryByText("Dante")).toBeNull();
});

test("keeps loading when a page has only milestones", () => {
  const milestones = [item("crew", "crew_milestone", "The Iron Crew")];
  showFeed(milestones);
  const { rerender } = render(<RecentFriendActivityWidget />);
  showFeed(milestones, milestones);
  rerender(<RecentFriendActivityWidget />);
  expect(fetchNextPage).toHaveBeenCalledTimes(2);
});
