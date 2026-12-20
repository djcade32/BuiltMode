import { render, screen } from "@testing-library/react-native";
import React from "react";
import { FlatList } from "react-native";
import CrewFeedList from "@/components/crews/CrewFeedList";
import { useUserFeedInfinite } from "@/hooks/social/useUserFeedInfinite";
import { usePublicProfiles } from "@/hooks/user/usePublicProfile";

jest.mock("@/hooks/social/useUserFeedInfinite", () => ({ useUserFeedInfinite: jest.fn() }));
jest.mock("@/hooks/user/usePublicProfile", () => ({ usePublicProfiles: jest.fn() }));
jest.mock("@/components/themed-text", () => ({ ThemedText: jest.requireActual("react-native").Text }));
jest.mock("@/components/feed/FeedItemView", () => {
  const { Text: MockText } = jest.requireActual("react-native");
  return function MockFeedItemView({ item }: { item: { feedItemId: string } }) {
    return <MockText>{`post ${item.feedItemId}`}</MockText>;
  };
});

const feed = jest.mocked(useUserFeedInfinite);
const fetchNextPage = jest.fn();
const showFeed = (items: object[], overrides: object = {}) => feed.mockReturnValue({
  data: { pages: [{ items }] }, isLoading: false, error: null, refetch: jest.fn(),
  hasNextPage: true, fetchNextPage, isFetchingNextPage: false, ...overrides,
} as any);

beforeEach(() => jest.clearAllMocks());

test("shows the posts of the crew and its members only", () => {
  showFeed([{ feedItemId: "p1", actorUid: "dante" }, { feedItemId: "p2", actorUid: "andre" },
    { feedItemId: "p3", actorUid: "iron-crew", type: "crew_milestone" }]);
  render(<CrewFeedList uid="norman" crewId="iron-crew" crewName="The Iron Crew" memberUids={["norman", "dante", "andre"]} />);
  expect(feed).toHaveBeenCalledWith("norman", 15, ["iron-crew", "norman", "dante", "andre"]);
  expect(screen.getByText("post p1")).toBeTruthy();
  expect(screen.getByText("post p2")).toBeTruthy();
  expect(screen.getByText("post p3")).toBeTruthy();
  // A crew has no personal profile to load.
  expect(usePublicProfiles).toHaveBeenLastCalledWith(["dante", "andre"]);
});

test("explains an empty crew feed", () => {
  showFeed([]);
  render(<CrewFeedList uid="norman" crewId="iron-crew" crewName="The Iron Crew" memberUids={["norman"]} />);
  expect(screen.getByText("No posts from this crew yet")).toBeTruthy();
  expect(screen.getByText("Workouts and milestones from The Iron Crew will show up here.")).toBeTruthy();
});

test("loads more posts at the end of the list, but not while a page is loading", () => {
  showFeed([{ feedItemId: "p1", actorUid: "dante" }]);
  const { rerender, UNSAFE_getByType } = render(<CrewFeedList uid="norman" crewId="iron-crew" crewName="Crew" memberUids={["dante"]} />);
  UNSAFE_getByType(FlatList).props.onEndReached();
  expect(fetchNextPage).toHaveBeenCalledTimes(1);

  showFeed([{ feedItemId: "p1", actorUid: "dante" }], { isFetchingNextPage: true });
  rerender(<CrewFeedList uid="norman" crewId="iron-crew" crewName="Crew" memberUids={["dante"]} />);
  UNSAFE_getByType(FlatList).props.onEndReached();
  expect(fetchNextPage).toHaveBeenCalledTimes(1);
});

test("shows an error when the feed can't load", () => {
  showFeed([], { error: new Error("offline"), data: undefined });
  render(<CrewFeedList uid="norman" crewId="iron-crew" crewName="Crew" memberUids={["dante"]} />);
  expect(screen.getByText("Error loading feed")).toBeTruthy();
});
