import React from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { AppState, FlatList } from "react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import MilestoneHistory from "@/app/(protected)/(tabs)/(profile)/milestoneHistory";
import MilestoneHistorySection from "@/components/profile/MilestoneHistorySection";
import { getMilestoneHistory, updateMilestone } from "@/services/milestone-service";
import { Milestone } from "@/packages/shared/src/schemas/milestone";
import { useUserStore } from "@/stores/user-store";

jest.unmock("@/components/ui/ThemedButton");
jest.mock("@expo/vector-icons", () => ({ Feather: "Feather", FontAwesome6: "FontAwesome6", MaterialIcons: "MaterialIcons" }));
jest.mock("react-native-safe-area-context", () => ({
  SafeAreaView: require("react-native").View,
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
const mockRouter = { push: jest.fn(), back: jest.fn() };
jest.mock("expo-router", () => ({ useRouter: () => mockRouter,
  useFocusEffect: (callback: () => void) => require("react").useEffect(callback, [callback]) }));
jest.mock("@/services/milestone-service", () => ({ getMilestoneHistory: jest.fn(), updateMilestone: jest.fn() }));
jest.mock("@/components/ui/Avatar", () => () => null);
const old: Milestone = { id: "activity_days_25", type: "activity_days_milestone", threshold: 25,
  weekId: "2026-11-30", achievedAt: 1000, expiresAt: 2000, dismissedAt: 1500, sharedAt: null, feedItemId: null };
const streak: Milestone = { ...old, id: `streak_${"a".repeat(64)}_4`, type: "week_streak_milestone", threshold: 4, streakId: "first" };
let client: QueryClient;
beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(getMilestoneHistory).mockReset();
  jest.mocked(updateMilestone).mockReset();
  useUserStore.setState({ user: { uid: "alice", displayName: "Alice", username: "alice" } as any });
  jest.spyOn(AppState, "addEventListener").mockReturnValue({ remove: jest.fn() });
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
  jest.mocked(getMilestoneHistory).mockResolvedValue({ items: [old], nextCursor: null });
});
afterEach(() => { cleanup(); client.clear(); jest.restoreAllMocks(); });
const show = (child = <MilestoneHistory />) => render(<QueryClientProvider client={client}>{child}</QueryClientProvider>);
test("profile previews two entries and View All navigates to history", async () => {
  jest.mocked(getMilestoneHistory).mockResolvedValue({ items: [old, streak,
    { ...old, id: "activity_days_50", threshold: 50 }], nextCursor: null });
  show(<MilestoneHistorySection />);
  expect(await screen.findByText("25 Active Days")).toBeTruthy();
  expect(screen.getByText("4-Week Streak")).toBeTruthy();
  expect(screen.queryByText("50 Active Days")).toBeNull();
  fireEvent.press(screen.getByLabelText("View all milestones"));
  expect(mockRouter.push).toHaveBeenCalledWith("/(protected)/(tabs)/(profile)/milestoneHistory");
});
test("empty preview hides while a failed preview offers retry", async () => {
  jest.mocked(getMilestoneHistory).mockRejectedValue(new Error("offline"));
  show(<MilestoneHistorySection />);
  const retry = await screen.findByText("Unable to load milestones. Tap to retry.");
  // The section refetches on focus too. Retry only starts a new request once that one has settled.
  await waitFor(() => expect(client.isFetching()).toBe(0));
  jest.mocked(getMilestoneHistory).mockResolvedValue({ items: [], nextCursor: null });
  fireEvent.press(retry);
  // The request finishes right away, but during a full parallel test run the
  // re-render can take a couple of seconds, so allow more than the default 1s.
  await waitFor(() => expect(screen.queryByText("MILESTONES")).not.toBeOnTheScreen(), { timeout: 5000 });
}, 10000);
test("history rows show the milestone type icon instead of a unit label", async () => {
  const score: Milestone = { ...old, id: "mode_score_90", type: "mode_score_milestone", threshold: 90, score: 92, scoreVersion: 2 };
  jest.mocked(getMilestoneHistory).mockResolvedValue({ items: [old, streak, score], nextCursor: null });
  show();
  await screen.findByText("25 Active Days");
  expect(screen.UNSAFE_getByProps({ name: "calendar-check" })).toBeTruthy();
  expect(screen.UNSAFE_getByProps({ name: "fire" })).toBeTruthy();
  expect(screen.UNSAFE_getByProps({ name: "gauge-high" })).toBeTruthy();
  for (const label of ["WKS", "DAYS", "SCORE"]) expect(screen.queryByText(label)).toBeNull();
});
test("cards show a share button or shared status instead of a menu", async () => {
  jest.mocked(getMilestoneHistory).mockResolvedValue({ items: [old, { ...streak, sharedAt: 3000, sharedVia: "manual", feedItemId: "post" }], nextCursor: null });
  show();
  expect(await screen.findByLabelText("Share 25 Active Days")).toBeTruthy();
  expect(screen.getByText("SHARED WITH FRIENDS")).toBeTruthy();
  expect(screen.queryByLabelText("Share 4-Week Streak")).toBeNull();
  expect(screen.queryByLabelText(/Options for/)).toBeNull();
});
test("history keeps expired/dismissed entries and separate repeated streaks", async () => {
  jest.mocked(getMilestoneHistory).mockResolvedValue({ items: [old, streak,
    { ...streak, id: `streak_${"b".repeat(64)}_4`, streakId: "second" }], nextCursor: null });
  show();
  expect(await screen.findByText("25 Active Days")).toBeTruthy();
  expect(screen.getAllByText("4-Week Streak")).toHaveLength(2);
});
test("history loads another page and retains earlier entries", async () => {
  jest.mocked(getMilestoneHistory).mockImplementation(async (_uid, _size, cursor) => cursor
    ? { items: [streak], nextCursor: null }
    : { items: [old], nextCursor: { achievedAt: old.achievedAt, id: old.id } });
  show();
  await screen.findByText("25 Active Days");
  fireEvent(screen.UNSAFE_getByType(FlatList), "onEndReached");
  expect(await screen.findByText("4-Week Streak")).toBeTruthy();
  expect(screen.getByText("25 Active Days")).toBeTruthy();
});
test("sharing an old milestone is guarded against double taps and updates the history status", async () => {
  let resolve!: (result: any) => void;
  jest.mocked(updateMilestone).mockImplementation(() => new Promise((done) => { resolve = done; }));
  show();
  fireEvent.press(await screen.findByText("SHARE MILESTONE"));
  const shareButton = screen.getByText("SHARE TO FEED");
  fireEvent.press(shareButton);
  fireEvent.press(shareButton);
  expect(updateMilestone).toHaveBeenCalledTimes(1);
  jest.mocked(getMilestoneHistory).mockResolvedValue({ items: [{ ...old, sharedAt: Date.now(), sharedVia: "manual", feedItemId: "post" }], nextCursor: null });
  await act(async () => resolve({ success: true, feedItemId: "post", sharedVia: "manual" }));
  expect(await screen.findByText("Milestone shared")).toBeTruthy();
  fireEvent.press(screen.getByText("DONE"));
  expect(await screen.findByText("SHARED WITH FRIENDS")).toBeTruthy();
  expect(screen.queryByText("SHARE MILESTONE")).toBeNull();
});
test("share failures keep the preview open for retry", async () => {
  jest.mocked(updateMilestone).mockRejectedValue(new Error("offline"));
  show();
  fireEvent.press(await screen.findByText("SHARE MILESTONE"));
  fireEvent.press(screen.getByText("SHARE TO FEED"));
  expect(await screen.findByText("Unable to share. Please try again.")).toBeTruthy();
});
test("switching accounts closes the preview and ignores the old sharing response", async () => {
  let resolve!: (result: any) => void;
  jest.mocked(updateMilestone).mockImplementation(() => new Promise((done) => { resolve = done; }));
  show();
  fireEvent.press(await screen.findByText("SHARE MILESTONE"));
  fireEvent.press(screen.getByText("SHARE TO FEED"));
  jest.mocked(getMilestoneHistory).mockResolvedValue({ items: [], nextCursor: null });
  act(() => useUserStore.setState({ user: { uid: "bob", displayName: "Bob", username: "bob" } as any }));
  await act(async () => resolve({ success: true, feedItemId: "post" }));
  expect(screen.queryByText("POST PREVIEW")).toBeNull();
  expect(screen.queryByText("Milestone shared")).toBeNull();
});

test("a pagination failure preserves history and offers an explicit retry", async () => {
  let failNextPage = true;
  jest.mocked(getMilestoneHistory).mockImplementation(async (_uid, _size, cursor) => {
    if (!cursor) return { items: [old], nextCursor: { achievedAt: old.achievedAt, id: old.id } };
    if (failNextPage) throw new Error("offline");
    return { items: [streak], nextCursor: null };
  });
  show();
  await screen.findByText("25 Active Days");
  fireEvent(screen.UNSAFE_getByType(FlatList), "onEndReached");
  const retry = await screen.findByText("Unable to load more. Tap to retry.");
  expect(screen.getByText("25 Active Days")).toBeTruthy();
  failNextPage = false;
  fireEvent.press(retry);
  expect(await screen.findByText("4-Week Streak")).toBeTruthy();
});
test("history displays an empty state without offering unearned achievements", async () => {
  jest.mocked(getMilestoneHistory).mockResolvedValue({ items: [], nextCursor: null });
  show();
  expect(await screen.findByText("Your earned milestones will appear here.")).toBeTruthy();
  expect(screen.queryByText("SHARE MILESTONE")).toBeNull();
});
