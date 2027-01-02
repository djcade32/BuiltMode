import React from "react";
import { Alert, AppState } from "react-native";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import MilestoneAnnouncement from "@/components/home/MilestoneAnnouncement";
import MilestoneFeedItem from "@/components/feed/feedItems/MilestoneFeedItem";
import { getMilestones, updateMilestone } from "@/services/milestone-service";
import { getFeedItemRespectInfo, respectFeedPost } from "@/services/social-service";
import { useUserStore } from "@/stores/user-store";
import { Milestone } from "@/packages/shared/src/schemas/milestone";

jest.unmock("@/components/ui/ThemedButton");
jest.mock("@expo/vector-icons", () => ({ Feather: "Feather", FontAwesome6: "FontAwesome6", MaterialIcons: "MaterialIcons" }));
jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock("@/services/milestone-service", () => ({ getMilestones: jest.fn(), updateMilestone: jest.fn() }));
jest.mock("@/services/social-service", () => ({ getFeedItemRespectInfo: jest.fn(), respectFeedPost: jest.fn() }));
jest.mock("@/hooks/user/usePublicProfile", () => ({ usePublicProfile: () => ({ profile: null }) }));
jest.mock("@/components/ui/Avatar", () => function MockAvatar({ avatarUrl }: { avatarUrl: string | null }) {
  const { Image } = require("react-native");
  return <Image testID="milestone-avatar" source={{ uri: avatarUrl }} />;
});
jest.mock("@/components/feed/FeedItemRespectUsersSheet", () => function MockRespects() {
  const { Text } = require("react-native"); return <Text>Respect list</Text>;
});
jest.mock("expo-router", () => ({
  useRouter: () => ({ push: jest.fn() }),
  useFocusEffect: (callback: () => void) => require("react").useEffect(callback, [callback]),
}));
const milestone: Milestone = {
  id: `streak_${"a".repeat(64)}_4`, type: "week_streak_milestone", threshold: 4, weekId: "2026-11-30",
  streakId: "2026-11-09", achievedAt: Date.now() - 1000, expiresAt: Date.now() + 86400000,
  dismissedAt: null, sharedAt: null, feedItemId: null,
};
let client: QueryClient;
beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(getMilestones).mockReset();
  jest.mocked(updateMilestone).mockReset();
  jest.spyOn(AppState, "addEventListener").mockReturnValue({ remove: jest.fn() });
  jest.spyOn(Alert, "alert").mockImplementation(() => {});
  useUserStore.setState({ user: { uid: "alice", displayName: "Alice", username: "alice", avatarUrl: "https://example.com/alice.jpg" } as any });
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false, gcTime: 0 } } });
  jest.mocked(getMilestones).mockResolvedValue([milestone]);
  jest.mocked(updateMilestone).mockResolvedValue({ success: true, feedItemId: "post" });
});
afterEach(() => { cleanup(); client.clear(); jest.restoreAllMocks(); });
const show = (child = <MilestoneAnnouncement />) => render(<QueryClientProvider client={client}>{child}</QueryClientProvider>);

test("shows a dismissible announcement and a caption-free share preview", async () => {
  show();
  expect(await screen.findByText("4 weeks of discipline.")).toBeTruthy();
  fireEvent.press(screen.getByText("SHARE MILESTONE"));
  expect(screen.getByText("POST PREVIEW")).toBeTruthy();
  expect(screen.getByTestId("milestone-avatar").props.source.uri).toBe("https://example.com/alice.jpg");
  expect(screen.getByText("MILESTONE")).toBeTruthy();
  expect(screen.getByText("@alice · Just now")).toBeTruthy();
  expect(screen.queryByLabelText("Give respect")).toBeNull();
  expect(getFeedItemRespectInfo).not.toHaveBeenCalled();
  expect(screen.getByText("Visible to friends only")).toBeTruthy();
  expect(screen.queryByText("CAPTION")).toBeNull();
  fireEvent.press(screen.getByRole("button", { name: "Close" }));
  expect(screen.queryByText("POST PREVIEW")).toBeNull();
  expect(updateMilestone).not.toHaveBeenCalled();
});
test("shares once during rapid taps, then removes the announcement", async () => {
  let resolve!: (value: any) => void;
  jest.mocked(updateMilestone).mockImplementation(() => new Promise((done) => { resolve = done; }));
  show();
  fireEvent.press(await screen.findByText("SHARE MILESTONE"));
  const button = screen.getByText("SHARE TO FEED");
  act(() => { fireEvent.press(button); fireEvent.press(button); });
  expect(updateMilestone).toHaveBeenCalledTimes(1);
  jest.mocked(getMilestones).mockResolvedValue([{ ...milestone, sharedAt: Date.now() }]);
  await act(async () => resolve({ success: true, feedItemId: "post" }));
  await waitFor(() => expect(screen.queryByText("MILESTONE REACHED")).not.toBeOnTheScreen());
  expect(await screen.findByText("Milestone shared")).toBeTruthy();
  fireEvent.press(screen.getByText("DONE"));
  expect(screen.queryByText("Milestone shared")).toBeNull();
});
test("sharing failure keeps the preview and allows retry", async () => {
  jest.mocked(updateMilestone).mockRejectedValueOnce(new Error("offline"));
  show(); fireEvent.press(await screen.findByText("SHARE MILESTONE"));
  fireEvent.press(screen.getByText("SHARE TO FEED"));
  expect(await screen.findByText("Unable to share. Please try again.")).toBeTruthy();
  fireEvent.press(screen.getByText("SHARE TO FEED"));
  await waitFor(() => expect(updateMilestone).toHaveBeenCalledTimes(2));
});
test("dismissal removes the card only after the server succeeds", async () => {
  jest.mocked(updateMilestone).mockRejectedValueOnce(new Error("offline"));
  show(); await screen.findByText("MILESTONE REACHED");
  await act(async () => { fireEvent.press(screen.getByLabelText("Dismiss milestone")); });
  await waitFor(() => expect(Alert.alert).toHaveBeenCalledWith("Unable to dismiss", expect.any(String)));
  expect(screen.getByText("MILESTONE REACHED")).toBeTruthy();
  jest.mocked(getMilestones).mockResolvedValue([{ ...milestone, dismissedAt: Date.now() }]);
  await waitFor(() => expect(screen.getByLabelText("Dismiss milestone")).toBeEnabled());
  await act(async () => { fireEvent.press(screen.getByLabelText("Dismiss milestone")); });
  await waitFor(() => expect(updateMilestone).toHaveBeenCalledTimes(2));
  await waitFor(() => expect(screen.queryByText("MILESTONE REACHED")).not.toBeOnTheScreen());
});
test.each([{ dismissedAt: 1 }, { sharedAt: 1 }, { expiresAt: Date.now() - 1 }])("hides handled or expired events %j", async (change) => {
  jest.mocked(getMilestones).mockResolvedValue([{ ...milestone, ...change }]);
  show();
  await waitFor(() => expect(client.getQueryData(["milestones", "alice"])).toBeDefined());
  expect(screen.queryByText("MILESTONE REACHED")).toBeNull();
});
test("switching accounts closes the old preview and suppresses its late confirmation", async () => {
  let resolve!: (value: any) => void;
  jest.mocked(updateMilestone).mockImplementation(() => new Promise((done) => { resolve = done; }));
  show(); fireEvent.press(await screen.findByText("SHARE MILESTONE")); fireEvent.press(screen.getByText("SHARE TO FEED"));
  jest.mocked(getMilestones).mockResolvedValue([]);
  act(() => useUserStore.setState({ user: { uid: "bob", displayName: "Bob", username: "bob" } as any }));
  await act(async () => resolve({ success: true, feedItemId: "post" }));
  expect(screen.queryByText("POST PREVIEW")).toBeNull();
  expect(Alert.alert).not.toHaveBeenCalled();
});
test("feed milestone supports optimistic respect and rollback without report or details", async () => {
  const post = { actorUid: "bob", actorDisplayName: "Bob", actorUsername: "bob", actorAvatarUrl: null,
    feedItemId: "post", type: "week_streak_milestone", createdAt: { seconds: 1, nanoseconds: 0 },
    milestone: { id: milestone.id, threshold: 4, achievedAt: milestone.achievedAt } } as any;
  const key = ["feed-items-respected-info", "post", { params: { uid: "alice", feedItemId: "post" } }];
  client.setQueryData(key, { isRespected: false, respectCount: 2 });
  jest.mocked(getFeedItemRespectInfo).mockResolvedValue({ isRespected: false, respectCount: 2 });
  let reject!: (error: Error) => void;
  jest.mocked(respectFeedPost).mockImplementation(() => new Promise((_resolve, fail) => { reject = fail; }));
  show(<MilestoneFeedItem feedItem={post} />);
  expect(screen.getByLabelText("4-Week Streak. 4 qualifying weeks of meeting a weekly training target.")).toBeTruthy();
  expect(screen.getByText("4")).toBeTruthy();
  expect(screen.getByText("WEEK STREAK")).toBeTruthy();
  expect(screen.getByText("MILESTONE")).toBeTruthy();
  expect(screen.queryByText(/report/i)).toBeNull(); expect(screen.queryByText(/view details/i)).toBeNull();
  fireEvent.press(screen.getByLabelText("Give respect"));
  await waitFor(() => expect(screen.getByLabelText("Remove respect")).toBeTruthy());
  await act(async () => reject(new Error("offline")));
  await waitFor(() => expect(screen.getByLabelText("Give respect")).toBeTruthy());
  // The count is part of the same button, so a friend can't open the list.
  fireEvent.press(screen.getByText("2"));
  await waitFor(() => expect(respectFeedPost).toHaveBeenCalledTimes(2));
  expect(screen.queryByText("Respect list")).toBeNull();
  await act(async () => reject(new Error("offline")));
});

describe("respects on your own milestone", () => {
  const showOwnPost = (respectCount: number) => {
    const info = { isRespected: false, respectCount };
    client.setQueryData(["feed-items-respected-info", "post", { params: { uid: "alice", feedItemId: "post" } }], info);
    jest.mocked(getFeedItemRespectInfo).mockResolvedValue(info);
    show(<MilestoneFeedItem feedItem={{ actorUid: "alice", actorDisplayName: "Alice", actorUsername: "alice", actorAvatarUrl: null,
      feedItemId: "post", type: "week_streak_milestone", createdAt: { seconds: 1, nanoseconds: 0 },
      milestone: { id: milestone.id, threshold: 4, achievedAt: milestone.achievedAt } } as any} />);
    fireEvent.press(screen.getByLabelText(`View ${respectCount} people who respected this post`));
  };

  test("with none, hides the count and doesn't open the list", () => {
    showOwnPost(0);
    expect(screen.queryByText("0")).toBeNull();
    expect(screen.queryByText("Respect list")).toBeNull();
  });

  test("with some, opens the list without giving respect", () => {
    showOwnPost(2);
    expect(screen.getByText("Respect list")).toBeTruthy();
    expect(respectFeedPost).not.toHaveBeenCalled();
  });
});

test("automatically shared milestones stay visible until dismissed without offering another share", async () => {
  const automatic = { ...milestone, sharedAt: Date.now(), sharedVia: "automatic" as const, feedItemId: "post" };
  jest.mocked(getMilestones).mockResolvedValue([automatic]);
  show();
  expect(await screen.findByText("SHARED WITH FRIENDS")).toBeTruthy();
  expect(screen.queryByText("SHARE MILESTONE")).toBeNull();
  expect(screen.getByLabelText("Dismiss milestone")).toBeTruthy();
  jest.mocked(getMilestones).mockResolvedValue([{ ...automatic, dismissedAt: Date.now() }]);
  await act(async () => { fireEvent.press(screen.getByLabelText("Dismiss milestone")); });
  await waitFor(() => expect(screen.queryByText("MILESTONE REACHED")).not.toBeOnTheScreen());
});
test("automatically shared announcements still expire", async () => {
  jest.mocked(getMilestones).mockResolvedValue([{ ...milestone, sharedAt: 1, sharedVia: "automatic", expiresAt: Date.now() - 1 }]);
  show();
  await waitFor(() => expect(client.getQueryData(["milestones", "alice"])).toBeDefined());
  expect(screen.queryByText("MILESTONE REACHED")).toBeNull();
});

const activityMilestone: Milestone = {
  id: "activity_days_50", type: "activity_days_milestone", threshold: 50,
  weekId: "2026-11-30", achievedAt: Date.now() - 1000, expiresAt: Date.now() + 86400000,
  dismissedAt: null, sharedAt: null, feedItemId: null,
};
test("activity-day announcement and preview use activity copy and existing sharing controls", async () => {
  jest.mocked(getMilestones).mockResolvedValue([activityMilestone]);
  show();
  expect(await screen.findByText("50 days of showing up.")).toBeTruthy();
  expect(screen.getByText("You completed workouts on 50 different days. Every day of effort counts.")).toBeTruthy();
  fireEvent.press(screen.getByText("SHARE MILESTONE"));
  expect(screen.getByLabelText("50 Active Days. 50 days of showing up.")).toBeTruthy();
  expect(screen.getByText("MILESTONE")).toBeTruthy();
  expect(screen.getByTestId("milestone-avatar")).toBeTruthy();
  expect(screen.queryByText("50-week streak")).toBeNull();
});
test("activity feed post renders active days, not a weekly streak", async () => {
  jest.mocked(getFeedItemRespectInfo).mockResolvedValue({ respectCount: 0, isRespected: false } as any);
  show(<MilestoneFeedItem feedItem={{
    feedItemId: "activity-post", type: "activity_days_milestone", actorUid: "alice",
    actorUsername: "alice", actorDisplayName: "Alice", actorAvatarUrl: null,
    milestone: { id: "activity_days_50", threshold: 50, achievedAt: Date.now() },
    createdAt: { seconds: Math.floor(Date.now() / 1000), nanoseconds: 0 },
  } as any} />);
  expect(screen.getByLabelText("50 Active Days. 50 days of showing up.")).toBeTruthy();
  expect(screen.getByText("50")).toBeTruthy();
  expect(screen.getByText("ACTIVE DAYS")).toBeTruthy();
  expect(screen.getByText("50 days of showing up.")).toBeTruthy();
  expect(screen.queryByText("50-week streak")).toBeNull();
  await waitFor(() => expect(getFeedItemRespectInfo).toHaveBeenCalled());
});

test("Mode Score announcement and preview describe a lifetime achievement", async () => {
  jest.mocked(getMilestones).mockResolvedValue([{
    id: "mode_score_90", type: "mode_score_milestone", threshold: 90, score: 92, scoreVersion: 2,
    weekId: milestone.weekId, achievedAt: milestone.achievedAt, expiresAt: milestone.expiresAt,
    dismissedAt: null, sharedAt: null, feedItemId: null,
  }]);
  show();
  expect(await screen.findByText("Mode Score 90 reached")).toBeTruthy();
  fireEvent.press(screen.getByText("SHARE MILESTONE"));
  expect(screen.getByText("A lifetime achievement in consistency.")).toBeTruthy();
  expect(screen.getByText("MILESTONE")).toBeTruthy();
  expect(screen.queryByText("90-week streak")).toBeNull();
});
test("Mode Score feed posts use achievement copy rather than a current score claim", async () => {
  jest.mocked(getFeedItemRespectInfo).mockResolvedValue({ respectCount: 0, isRespected: false } as any);
  show(<MilestoneFeedItem feedItem={{
    feedItemId: "score-post", type: "mode_score_milestone", actorUid: "alice",
    actorUsername: "alice", actorDisplayName: "Alice", actorAvatarUrl: null,
    milestone: { id: "mode_score_90", threshold: 90, achievedAt: Date.now() },
    createdAt: { seconds: Math.floor(Date.now() / 1000), nanoseconds: 0 },
  } as any} />);
  expect(screen.getByLabelText("Mode Score 90 Reached. A lifetime achievement in consistency.")).toBeTruthy();
  expect(screen.getByText("90")).toBeTruthy();
  expect(screen.getByText("MODE SCORE")).toBeTruthy();
  expect(screen.getByText("A lifetime achievement in consistency.")).toBeTruthy();
  await waitFor(() => expect(getFeedItemRespectInfo).toHaveBeenCalled());
});
