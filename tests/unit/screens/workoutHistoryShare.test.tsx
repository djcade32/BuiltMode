import WorkoutHistoryDetails from "@/app/(protected)/(workoutHistoryDetails)/[sessionId]";
import { getCustomExercises } from "@/services/custom-exercise-service";
import { getRecordHistory } from "@/services/exercise-stats-service";
import { fetchActiveDateKeys, fetchUserWeekAggregate } from "@/services/user-service";
import { useUserStore } from "@/stores/user-store";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react-native";
import { Image } from "expo-image";
import { Share } from "react-native";
import { makeExercise } from "../../test-utils/workout-fixtures";

const mockMenu = jest.fn();
const mockShareSheet = jest.fn();

jest.mock("@/components/ui/DropdownMenu", () => (props: any) => { mockMenu(props); return props.renderTriggerItem; });
jest.mock("@/components/workout/ShareWorkoutSheet", () => (props: any) => { mockShareSheet(props); return null; });
jest.mock("@/components/feed/FeedItemRespectUsersSheet", () => () => null);
jest.mock("@expo/vector-icons", () => ({ MaterialIcons: "MaterialIcons", MaterialCommunityIcons: "MaterialCommunityIcons", FontAwesome: "FontAwesome", FontAwesome6: "FontAwesome6" }));
jest.mock("expo-image", () => ({ Image: { prefetch: jest.fn(), getCachePathAsync: jest.fn() } }));
jest.mock("expo-router", () => ({ useRouter: () => ({ back: jest.fn(), push: jest.fn() }), useLocalSearchParams: () => ({ sessionId: "w1" }) }));
jest.mock("react-native-linear-gradient", () => require("react-native").View);
jest.mock("@/stores/workout-store", () => ({ useWorkoutStore: () => ({}) }));
jest.mock("@/hooks/workouts/useWorkoutCalories", () => ({ useWorkoutCalories: () => null }));
jest.mock("@/services/social-service", () => ({ respectFeedPost: jest.fn(), getFeedItemRespectInfo: jest.fn().mockResolvedValue(null) }));
jest.mock("@/services/custom-exercise-service", () => ({ getCustomExercises: jest.fn() }));
jest.mock("@/services/exercise-stats-service", () => ({ getRecordHistory: jest.fn() }));
jest.mock("@/services/user-service", () => ({ fetchActiveDateKeys: jest.fn(), fetchUserWeekAggregate: jest.fn() }));

const workout = {
  uid: "alice", sessionId: "w1", name: "Push Day", workoutType: "strength", duration: 2700, status: "completed",
  weekId: "2026-12-14", localDateKey: "2026-12-16", photoUrl: "https://photos.test/w1.jpg",
  exercises: [makeExercise({ exerciseId: "bench" })],
};
let client: QueryClient;

const renderWorkout = (overrides: object = {}) => {
  client.setQueryData(["workout", "w1", { params: { sessionId: "w1" } }], { ...workout, ...overrides });
  render(<QueryClientProvider client={client}><WorkoutHistoryDetails /></QueryClientProvider>);
};
const shareOption = () => mockMenu.mock.lastCall[0].options.find((option: any) => option.text === "Share Workout");
const openShare = async () => {
  await act(async () => { shareOption().onSelect(); });
  await waitFor(() => expect(mockShareSheet).toHaveBeenCalled());
  return mockShareSheet.mock.lastCall[0];
};

beforeEach(() => {
  jest.clearAllMocks();
  useUserStore.setState({ user: { uid: "alice", username: "alice" } as any });
  client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity, gcTime: Infinity } } });
  jest.mocked(fetchUserWeekAggregate).mockResolvedValue({ weekId: "2026-12-14", isOfficialWeek: true, weeklyTargetDays: 4, activeDaysThisWeek: 4, streakWeeks: 6 } as any);
  jest.mocked(fetchActiveDateKeys).mockResolvedValue(["2026-12-14", "2026-12-16", "2026-12-17", "2026-12-18"]);
  jest.mocked(getRecordHistory).mockResolvedValue([{ sessionId: "w0", recordType: "maxWeight" }, { sessionId: "w1", recordType: "maxWeight" }] as any);
  jest.mocked(getCustomExercises).mockResolvedValue([]);
  jest.mocked(Image.prefetch).mockResolvedValue(true);
  jest.mocked(Image.getCachePathAsync).mockResolvedValue("/cache/w1.jpg");
});
afterEach(() => { cleanup(); client.clear(); });

test("shares the workout with the week, PRs and photo from that day", async () => {
  renderWorkout();
  expect(fetchUserWeekAggregate).not.toHaveBeenCalled();
  const { data, photoUri, link } = await openShare();
  expect(data.week).toMatchObject({ activeDays: 2, targetDays: 4, streakWeeks: 0 });
  expect(data.target).toBeUndefined();
  expect(data.rows[0]).toMatchObject({ name: "Bench Press", isPR: true });
  expect(photoUri).toBe("file:///cache/w1.jpg");
  expect(link).toBe("https://links.getbuiltmode.com/workout/w1");
});

test("counts the muscles picked for a custom exercise", async () => {
  const id = "a".repeat(64);
  jest.mocked(getCustomExercises).mockResolvedValue([
    { id, name: "Landmine Row", type: "strength", metricType: "weight_reps", mainMuscles: ["back"] },
  ]);
  renderWorkout({ exercises: [makeExercise({ name: "Landmine Row", exerciseId: `custom:${id}` })] });
  const { data } = await openShare();
  expect(getCustomExercises).toHaveBeenCalledWith("alice");
  expect(data.muscles.main.map(({ muscle }: { muscle: string }) => muscle)).toEqual(["back"]);
});

test("still opens without the parts that can't load", async () => {
  jest.mocked(fetchUserWeekAggregate).mockRejectedValue(new Error("offline"));
  jest.mocked(getRecordHistory).mockRejectedValue(new Error("offline"));
  jest.mocked(getCustomExercises).mockRejectedValue(new Error("offline"));
  jest.mocked(Image.prefetch).mockResolvedValue(false);
  renderWorkout();
  const { data, photoUri } = await openShare();
  expect(data.title).toBe("Push Day");
  expect(data.week).toBeUndefined();
  expect(data.rows[0].isPR).toBe(false);
  expect(photoUri).toBeNull();
});

test("stops waiting for a request that hangs", async () => {
  jest.useFakeTimers();
  try {
    jest.mocked(Image.prefetch).mockReturnValue(new Promise(() => {}));
    renderWorkout();
    act(() => { shareOption().onSelect(); });
    expect(screen.getByLabelText("Preparing workout to share")).toBeTruthy();
    await act(async () => { await jest.advanceTimersByTimeAsync(8_000); });
    expect(mockShareSheet.mock.lastCall[0]).toMatchObject({ photoUri: null, data: { title: "Push Day" } });
  } finally {
    jest.useRealTimers();
  }
});

test("shares as text and closes the sheet", async () => {
  const share = jest.spyOn(Share, "share").mockResolvedValue({ action: Share.dismissedAction } as any);
  renderWorkout();
  const sheet = await openShare();
  await sheet.onShareText(null);
  expect(share).toHaveBeenCalledWith({ message: expect.stringContaining("Push Day\n45 min") }, expect.any(Object));
  mockShareSheet.mockClear();
  act(() => sheet.onClose());
  expect(mockShareSheet).not.toHaveBeenCalled();
  share.mockRestore();
});

test.each([
  ["a friend's workout", { uid: "bob" }],
  ["a voided workout", { status: "voided" }],
])("has no share option on %s", (_, overrides) => {
  renderWorkout(overrides);
  expect(mockMenu).toHaveBeenCalled();
  expect(shareOption()).toBeUndefined();
});
