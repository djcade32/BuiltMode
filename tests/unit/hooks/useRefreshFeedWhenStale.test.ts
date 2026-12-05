import { FEED_STALE_TIME_MS, useRefreshFeedWhenStale } from "@/hooks/social/useRefreshFeedWhenStale";
import { act, renderHook } from "@testing-library/react-native";
import { AppState, AppStateStatus } from "react-native";

let mockFocused = true;
jest.mock("expo-router", () => ({
  useFocusEffect: (callback: () => void) => {
    const React = jest.requireActual<typeof import("react")>("react");
    const focused = mockFocused;
    React.useEffect(() => (focused ? callback() : undefined), [callback, focused]);
  },
}));

const NOW = Date.parse("2026-12-05T12:00:00Z");
const FRESH = NOW - 60 * 1000;
const STALE = NOW - FEED_STALE_TIME_MS - 1;

let changeAppState: (state: AppStateStatus) => void;
const remove = jest.fn();
const refetch = jest.fn().mockResolvedValue(undefined);

type Props = { updatedAt: number; fetching: boolean };

const show = (dataUpdatedAt: number, isFetching = false) =>
  renderHook<void, Props>(
    ({ updatedAt, fetching }) => useRefreshFeedWhenStale({ dataUpdatedAt: updatedAt, isFetching: fetching, refetch }),
    { initialProps: { updatedAt: dataUpdatedAt, fetching: isFetching } },
  );

beforeEach(() => {
  jest.clearAllMocks();
  mockFocused = true;
  jest.spyOn(Date, "now").mockReturnValue(NOW);
  jest.spyOn(AppState, "addEventListener").mockImplementation((_event, callback) => {
    changeAppState = callback;
    return { remove };
  });
});
afterEach(() => jest.restoreAllMocks());

test("does not refetch fresh data when the feed gains focus", () => {
  show(FRESH);
  expect(refetch).not.toHaveBeenCalled();
});

test("refetches stale data when the feed gains focus", () => {
  show(STALE);
  expect(refetch).toHaveBeenCalledTimes(1);
});

test("does nothing before the first load finishes", () => {
  show(0);
  expect(refetch).not.toHaveBeenCalled();
});

test("skips the refetch while a fetch is already running", () => {
  show(STALE, true);
  expect(refetch).not.toHaveBeenCalled();
});

test("refetches when the app returns to the foreground with stale data", () => {
  show(FRESH);
  jest.mocked(Date.now).mockReturnValue(FRESH + FEED_STALE_TIME_MS + 1);
  act(() => changeAppState("background"));
  expect(refetch).not.toHaveBeenCalled();
  act(() => changeAppState("active"));
  expect(refetch).toHaveBeenCalledTimes(1);
});

test("uses the latest query state without re-running the focus effect", () => {
  const { rerender } = show(STALE, true);
  rerender({ updatedAt: STALE, fetching: false });
  expect(refetch).not.toHaveBeenCalled();
  act(() => changeAppState("active"));
  expect(refetch).toHaveBeenCalledTimes(1);
});

test("stops listening to app state when the feed loses focus", () => {
  const { rerender } = show(FRESH);
  mockFocused = false;
  rerender({ updatedAt: FRESH, fetching: false });
  expect(remove).toHaveBeenCalledTimes(1);
});
