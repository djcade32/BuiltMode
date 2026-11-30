import { useWorkoutActivity } from "@/hooks/user/useWorkoutActivity";
import { fetchUserMonthAggregate } from "@/services/user-service";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import { createElement, PropsWithChildren } from "react";
import { AppState, AppStateStatus } from "react-native";

let mockUser: { uid: string; homeTimezone: string } | null;
let mockFocused = true;
jest.mock("@/stores/user-store", () => ({ useUserStore: () => ({ user: mockUser }) }));
jest.mock("@/services/user-service", () => ({ fetchUserMonthAggregate: jest.fn() }));
jest.mock("expo-router", () => ({
  useFocusEffect: (callback: () => void) => {
    const React = require("react");
    const focused = mockFocused;
    React.useEffect(() => focused ? callback() : undefined, [callback, focused]);
  },
}));

let resume: (state: AppStateStatus) => void;
let now: number;
let client: QueryClient;
const remove = jest.fn();
const show = () => renderHook(useWorkoutActivity, {
  wrapper: ({ children }: PropsWithChildren) => createElement(QueryClientProvider, { client }, children),
});
const month = (workoutCountByDate: Record<string, number>) => ({ workoutCountByDate }) as NonNullable<Awaited<ReturnType<typeof fetchUserMonthAggregate>>>;

beforeEach(() => {
  jest.clearAllMocks();
  mockUser = { uid: "alice", homeTimezone: "America/New_York" };
  mockFocused = true;
  now = Date.parse("2026-12-01T02:00:00Z"); // Still November 30 in the home timezone.
  jest.spyOn(Date, "now").mockImplementation(() => now);
  jest.spyOn(AppState, "addEventListener").mockImplementation((_event, callback) => {
    resume = callback;
    return { remove };
  });
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  jest.mocked(fetchUserMonthAggregate).mockResolvedValue(null);
});
afterEach(() => { client.clear(); jest.restoreAllMocks(); });

test("uses the home timezone and reads only the months needed", async () => {
  jest.mocked(fetchUserMonthAggregate).mockResolvedValue(month({ "2026-11-30": 4 }));
  const { result } = show();
  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  expect(fetchUserMonthAggregate).toHaveBeenCalledWith({ params: { uid: "alice", monthId: "2026-11" } });
  expect(result.current.activity.label).toBe("November 3 – November 30");
  expect(result.current.activity.activeDays).toBe(1);
});

test("combines month data without shifting recorded workout dates", async () => {
  now = Date.parse("2026-12-04T12:00:00Z");
  jest.mocked(fetchUserMonthAggregate).mockImplementation(async ({ params }) =>
    month(params.monthId === "2026-11" ? { "2026-11-30": 2 } : { "2026-12-02": 1 }),
  );
  const { result } = show();
  await waitFor(() => expect(result.current.activity.activeDays).toBe(2));
  expect(fetchUserMonthAggregate).toHaveBeenCalledWith({ params: { uid: "alice", monthId: "2026-12" } });
  expect(result.current.activity.cells.find((day) => day?.date === "2026-11-30")?.trained).toBe(true);
});

test("treats missing aggregates as no workouts", async () => {
  const { result } = show();
  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  expect(result.current.activity.activeDays).toBe(0);
});

test("reports a failed month fetch instead of presenting partial totals", async () => {
  now = Date.parse("2026-12-04T12:00:00Z");
  jest.mocked(fetchUserMonthAggregate).mockImplementation(async ({ params }) => {
    if (params.monthId === "2026-12") throw new Error("offline");
    return month({ "2026-11-30": 1 });
  });
  const { result } = show();
  await waitFor(() => expect(result.current.isError).toBe(true));
  expect(result.current.data).toBeUndefined();
});

test("refreshes on app resume and screen focus after a workout", async () => {
  const { result, rerender, unmount } = show();
  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  jest.mocked(fetchUserMonthAggregate).mockResolvedValue(month({ "2026-11-30": 1 }));
  act(() => resume("active"));
  await waitFor(() => expect(result.current.activity.activeDays).toBe(1));
  mockFocused = false;
  rerender({});
  jest.mocked(fetchUserMonthAggregate).mockResolvedValue(month({ "2026-11-29": 1, "2026-11-30": 1 }));
  mockFocused = true;
  rerender({});
  await waitFor(() => expect(result.current.activity.activeDays).toBe(2));
  unmount();
  expect(remove).toHaveBeenCalled();
});

test("rolls into a new month when the app resumes", async () => {
  const { result } = show();
  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  now = Date.parse("2026-12-01T05:01:00Z");
  act(() => resume("active"));
  await waitFor(() => expect(result.current.activity.label).toBe("November 4 – December 1"));
  await waitFor(() => expect(fetchUserMonthAggregate).toHaveBeenCalledWith({ params: { uid: "alice", monthId: "2026-12" } }));
});

test("checks for midnight while visible without polling workout data every minute", async () => {
  let tick!: () => void;
  const originalSetInterval = global.setInterval;
  jest.spyOn(global, "setInterval").mockImplementation((callback, delay, ...args) => {
    if (delay === 60_000) tick = callback as () => void;
    return originalSetInterval(callback, delay, ...args);
  });
  const originalState = AppState.currentState;
  AppState.currentState = "active";
  try {
    const { result } = show();
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    const calls = jest.mocked(fetchUserMonthAggregate).mock.calls.length;
    act(() => tick());
    expect(fetchUserMonthAggregate).toHaveBeenCalledTimes(calls);
    now = Date.parse("2026-12-01T05:01:00Z");
    act(() => tick());
    await waitFor(() => expect(result.current.activity.label).toBe("November 4 – December 1"));
  } finally {
    AppState.currentState = originalState;
  }
});

test("keeps cached activity isolated between accounts", async () => {
  jest.mocked(fetchUserMonthAggregate).mockResolvedValue(month({ "2026-11-30": 1 }));
  const { result, rerender } = show();
  await waitFor(() => expect(result.current.activity.activeDays).toBe(1));
  mockUser = { uid: "bob", homeTimezone: "America/New_York" };
  jest.mocked(fetchUserMonthAggregate).mockResolvedValue(null);
  rerender({});
  expect(result.current.activity.activeDays).toBe(0);
  await waitFor(() => expect(result.current.isSuccess).toBe(true));
  expect(fetchUserMonthAggregate).toHaveBeenLastCalledWith({ params: { uid: "bob", monthId: "2026-11" } });
});

test("does not fetch when signed out", () => {
  mockUser = null;
  const { result } = show();
  expect(result.current.available).toBe(false);
  expect(fetchUserMonthAggregate).not.toHaveBeenCalled();
});
