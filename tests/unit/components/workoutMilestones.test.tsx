import React from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { AppState } from "react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import WorkoutMilestoneAnnouncements from "@/components/workout/WorkoutMilestoneAnnouncements";
import { getWorkoutMilestones, updateMilestone } from "@/services/milestone-service";
import { useUserStore } from "@/stores/user-store";
import { Milestone } from "@/packages/shared/src/schemas/milestone";
jest.mock("@expo/vector-icons", () => ({ Feather: "Feather" }));
jest.mock("@/services/milestone-service", () => ({ getWorkoutMilestones: jest.fn(), updateMilestone: jest.fn() }));
jest.mock("@/components/milestones/ShareMilestoneSheet", () => function Sheet({ onShare, onClose, shared, error, isPending }: any) {
  const { Pressable, Text, View } = require("react-native");
  return <View><Text>Share preview</Text><Text>{error}</Text>
    {shared ? <Pressable onPress={onClose}><Text>Done</Text></Pressable>
      : <Pressable disabled={isPending} onPress={onShare}><Text>Confirm share</Text></Pressable>}</View>;
});
const activity: Milestone = { id: "activity_days_25", type: "activity_days_milestone", threshold: 25,
  weekId: "2026-11-30", achievedAt: Date.now(), expiresAt: Date.now() + 86400000,
  dismissedAt: null, sharedAt: null, feedItemId: null, earnedVia: "workout", workoutSessionId: "session" };
const score: Milestone = { ...activity, id: "mode_score_90", type: "mode_score_milestone", threshold: 90, score: 90, scoreVersion: 2 };
let client: QueryClient;
beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(getWorkoutMilestones).mockReset().mockResolvedValue([activity]);
  jest.mocked(updateMilestone).mockReset().mockResolvedValue({ success: true, feedItemId: "post" });
  useUserStore.setState({ user: { uid: "alice", displayName: "Alice", username: "alice" } as any });
  jest.spyOn(AppState, "addEventListener").mockReturnValue({ remove: jest.fn() });
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
});
afterEach(() => { cleanup(); client.clear(); jest.restoreAllMocks(); });
const show = () => render(<QueryClientProvider client={client}><WorkoutMilestoneAnnouncements uid="alice" sessionId="session" /></QueryClientProvider>);
test("shows both earned categories but excludes older, finalization, and lower score announcements", async () => {
  jest.mocked(getWorkoutMilestones).mockResolvedValue([activity, score,
    { ...activity, id: "activity_days_50", threshold: 50, workoutSessionId: "other" },
    { ...score, id: "mode_score_100", threshold: 100, earnedVia: "week_finalization" },
    { ...score, id: "mode_score_75", threshold: 75, expiresAt: 1 }]);
  show();
  expect(await screen.findByText("25 days of showing up.")).toBeTruthy();
  expect(screen.getByText("Mode Score 90 reached")).toBeTruthy();
  expect(screen.getAllByText("MILESTONE REACHED")).toHaveLength(2);
});
test("automatically shared achievements show status without another share action", async () => {
  jest.mocked(getWorkoutMilestones).mockResolvedValue([{ ...activity, sharedAt: Date.now(), sharedVia: "automatic" }]);
  show();
  expect(await screen.findByText("SHARED WITH FRIENDS")).toBeTruthy();
  expect(screen.queryByText("SHARE MILESTONE")).toBeNull();
});
test("dismissal hides the banner and refreshes the other milestone views", async () => {
  show();
  await screen.findByText("MILESTONE REACHED");
  jest.mocked(getWorkoutMilestones).mockResolvedValue([{ ...activity, dismissedAt: Date.now() }]);
  await act(async () => { fireEvent.press(screen.getByLabelText("Dismiss milestone")); });
  await waitFor(() => expect(screen.queryByText("MILESTONE REACHED")).not.toBeOnTheScreen());
  expect(updateMilestone).toHaveBeenCalledWith(activity.id, "dismiss");
});
test("manual sharing uses the existing sheet and removes the handled announcement", async () => {
  show();
  fireEvent.press(await screen.findByText("SHARE MILESTONE"));
  jest.mocked(getWorkoutMilestones).mockResolvedValue([{ ...activity, sharedAt: Date.now(), sharedVia: "manual" }]);
  fireEvent.press(screen.getByText("Confirm share"));
  expect(await screen.findByText("Done")).toBeTruthy();
  fireEvent.press(screen.getByText("Done"));
  await waitFor(() => expect(screen.queryByText("MILESTONE REACHED")).not.toBeOnTheScreen());
});
test("leaves no gap when the workout earned no milestone", async () => {
  let finishLoading: (milestones: Milestone[]) => void = () => {};
  jest.mocked(getWorkoutMilestones).mockReturnValue(new Promise((resolve) => { finishLoading = resolve; }));
  const view = show();
  const expectNothingShown = () => expect(view.toJSON()).toMatchObject({ props: { style: false }, children: null });
  expectNothingShown();
  await act(async () => { finishLoading([]); });
  expectNothingShown();
});
test("lookup failure offers retry without blocking completion", async () => {
  jest.mocked(getWorkoutMilestones).mockRejectedValue(new Error("offline"));
  show();
  const retry = await screen.findByText("Unable to load milestones. Tap to retry.");
  jest.mocked(getWorkoutMilestones).mockResolvedValue([activity]);
  fireEvent.press(retry);
  expect(await screen.findByText("25 days of showing up.")).toBeTruthy();
});
test("switching accounts closes the preview and ignores a late result", async () => {
  let resolve!: (result: any) => void;
  jest.mocked(updateMilestone).mockImplementation(() => new Promise((done) => { resolve = done; }));
  show();
  fireEvent.press(await screen.findByText("SHARE MILESTONE"));
  fireEvent.press(screen.getByText("Confirm share"));
  act(() => useUserStore.setState({ user: { uid: "bob" } as any }));
  await act(async () => resolve({ success: true, feedItemId: "post" }));
  expect(screen.queryByText("Share preview")).toBeNull();
  expect(screen.queryByText("Done")).toBeNull();
});
