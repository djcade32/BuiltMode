import FeedItemView from "@/components/feed/FeedItemView";
import { useMyCrews } from "@/hooks/crews/useMyCrews";
import { useQuery } from "@/hooks/useQuery";
import type { FeedItem } from "@builtmode/shared";
import { fireEvent, render, screen } from "@testing-library/react-native";
import React from "react";

const mockNavigate = jest.fn();
const mockToggleRespect = jest.fn();

jest.mock("expo-router", () => ({ useRouter: () => ({ navigate: mockNavigate }) }));
jest.mock("@/hooks/useQuery", () => ({ useQuery: jest.fn() }));
jest.mock("@/hooks/crews/useMyCrews", () => ({ useMyCrews: jest.fn() }));
jest.mock("@/hooks/social/useRespectFeedPost", () => ({
  useRespectFeedPost: () => ({ toggleRespect: mockToggleRespect, isPending: false }),
}));
jest.mock("@/hooks/user/usePublicProfile", () => ({ usePublicProfile: () => ({ profile: null }) }));
jest.mock("@/services/social-service", () => ({ getFeedItemRespectInfo: jest.fn() }));
jest.mock("@/stores/user-store", () => ({
  useUserStore: (selector: (state: unknown) => unknown) => selector({ user: { uid: "dante" } }),
}));
jest.mock("@/components/feed/feedItems/WorkoutCompleteFeedItem", () => () => null);
jest.mock("@/components/feed/feedItems/MilestoneFeedItem", () => () => null);
jest.mock("@/components/themed-text", () => ({ ThemedText: jest.requireActual("react-native").Text }));
jest.mock("@/components/ui/Avatar", () => () => null);
jest.mock("@expo/vector-icons", () => ({ FontAwesome6: "FontAwesome6", MaterialIcons: "MaterialIcons" }));

const post = {
  feedItemId: "post", type: "crew_milestone", crewMilestoneType: "full_weeks", actorUid: "iron-crew",
  actorDisplayName: "Old Name", createdAt: { seconds: 1, nanoseconds: 0 },
  milestone: { id: "full_weeks_10", threshold: 10, achievedAt: 1 },
} as unknown as FeedItem;

const showPost = (respectCount: number) => {
  jest.mocked(useQuery).mockReturnValue({ data: { respectCount, isRespected: false } } as any);
  render(<FeedItemView item={post} />);
};

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(useMyCrews).mockReturnValue({ data: [{ crewId: "iron-crew", name: "The Iron Crew" }] } as any);
});

test("shows the crew's current name and milestone, and opens the crew", () => {
  showPost(3);
  expect(screen.getByText("The Iron Crew")).toBeTruthy();
  expect(screen.getByText("CREW MILESTONE")).toBeTruthy();
  expect(screen.getByLabelText("10 Full Weeks. Everyone met their target in 10 weeks.")).toBeTruthy();
  fireEvent.press(screen.getByLabelText("View The Iron Crew"));
  expect(mockNavigate).toHaveBeenCalledWith("/(protected)/(tabs)/(feed)/crews/iron-crew");
});

test("tapping the fist or the count gives respect", () => {
  showPost(3);
  fireEvent.press(screen.getByLabelText("Give respect"));
  fireEvent.press(screen.getByText("3"));
  expect(mockToggleRespect).toHaveBeenCalledTimes(2);
});

test("hides the count when nobody has given respect", () => {
  showPost(0);
  expect(screen.queryByText("0")).toBeNull();
});

test("a kept pledge shows who kept it and what they promised", () => {
  const pledge = { uid: "norman", displayName: "Norman", sentence: "Back Squat, 2 times a week, for 4 weeks", weeksKept: 4 };
  jest.mocked(useQuery).mockReturnValue({ data: { respectCount: 0, isRespected: false } } as any);
  render(<FeedItemView item={{ ...post, type: "crew_pledge", pledge }} />);
  expect(screen.getByText("PLEDGE KEPT")).toBeTruthy();
  expect(screen.getByText("Norman kept their pledge: Back Squat, 2 times a week, for 4 weeks.")).toBeTruthy();
  fireEvent.press(screen.getByLabelText("Give respect"));
  expect(mockToggleRespect).toHaveBeenCalled();
});
