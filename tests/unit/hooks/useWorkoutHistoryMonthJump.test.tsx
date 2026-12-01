import { useWorkoutHistoryMonthJump } from "@/hooks/workouts/useWorkoutHistoryMonthJump";
import { getUserWorkoutMonths } from "@/services/workout-service";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import { PropsWithChildren } from "react";

jest.mock("@/services/workout-service", () => ({ getUserWorkoutMonths: jest.fn() }));
const workout = (month: number) => ({ completedAt: { seconds: new Date(2026, month - 1, 15).getTime() / 1000 } });
const resultFor = (months: number[], hasNextPage = true) => ({
  data: { pages: months.map((month) => ({ items: [workout(month)], hasMore: hasNextPage })) },
  hasNextPage, isError: false,
});
let history: any;
let client: QueryClient;
const show = () => renderHook<ReturnType<typeof useWorkoutHistoryMonthJump>, { uid: string; visible: boolean }>(({ uid, visible }) => useWorkoutHistoryMonthJump(uid, visible, history), {
  initialProps: { uid: "alice", visible: true },
  wrapper: ({ children }: PropsWithChildren) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
});
beforeEach(() => {
  jest.clearAllMocks();
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  jest.mocked(getUserWorkoutMonths).mockResolvedValue(["2026-11", "2026-10", "2026-09"]);
  history = { ...resultFor([11]), fetchNextPage: jest.fn(), refetch: jest.fn() };
});
afterEach(() => client.clear());

async function ready() {
  const view = show();
  await waitFor(() => expect(view.result.current.monthsQuery.isSuccess).toBe(true));
  return view;
}

test("loads intervening pages until the selected month is present", async () => {
  history.fetchNextPage.mockResolvedValueOnce(resultFor([11, 10])).mockResolvedValueOnce(resultFor([11, 10, 9]));
  const { result } = await ready();
  await act(async () => expect(await result.current.jumpToMonth("2026-09")).toBe(true));
  expect(history.fetchNextPage).toHaveBeenCalledTimes(2);
  expect(history.fetchNextPage).toHaveBeenCalledWith({ cancelRefetch: false });
  expect(result.current.pagesLoaded).toBe(2);
});

test("does not fetch pages for an already loaded month", async () => {
  const { result } = await ready();
  await act(async () => expect(await result.current.jumpToMonth("2026-11")).toBe(true));
  expect(history.fetchNextPage).not.toHaveBeenCalled();
});

test("rejects unavailable month choices", async () => {
  const { result } = await ready();
  await act(async () => expect(await result.current.jumpToMonth("2020-01")).toBe(false));
  expect(history.fetchNextPage).not.toHaveBeenCalled();
});

test("cancellation prevents further pagination and successful navigation", async () => {
  let finish!: (value: any) => void;
  history.fetchNextPage.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
  const { result } = await ready();
  let pending!: Promise<boolean>;
  act(() => { pending = result.current.jumpToMonth("2026-09"); });
  expect(result.current.isJumping).toBe(true);
  act(() => result.current.cancel());
  await act(async () => { finish(resultFor([11, 10, 9])); expect(await pending).toBe(false); });
  expect(history.fetchNextPage).toHaveBeenCalledTimes(1);
  expect(result.current.isJumping).toBe(false);
});

test("prevents duplicate jumps", async () => {
  let finish!: (value: any) => void;
  history.fetchNextPage.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
  const { result } = await ready();
  let pending!: Promise<boolean>;
  act(() => { pending = result.current.jumpToMonth("2026-10"); });
  await act(async () => expect(await result.current.jumpToMonth("2026-09")).toBe(false));
  await act(async () => { finish(resultFor([11, 10])); await pending; });
  expect(history.fetchNextPage).toHaveBeenCalledTimes(1);
});

test("surfaces page errors and permits retry", async () => {
  history.fetchNextPage.mockResolvedValueOnce({ ...resultFor([11]), isError: true }).mockResolvedValueOnce(resultFor([11, 10]));
  const { result } = await ready();
  await act(async () => expect(await result.current.jumpToMonth("2026-10")).toBe(false));
  expect(result.current.jumpError).toContain("Please try again");
  await act(async () => expect(await result.current.jumpToMonth("2026-10")).toBe(true));
  expect(result.current.jumpError).toBeNull();
});

test("stops if history ends or pagination makes no progress", async () => {
  history.fetchNextPage.mockResolvedValueOnce(resultFor([11, 10], false));
  const { result } = await ready();
  await act(async () => expect(await result.current.jumpToMonth("2026-09")).toBe(false));
  expect(result.current.jumpError).toContain("No workouts remain");
  history.fetchNextPage.mockResolvedValueOnce(resultFor([11]));
  await act(async () => expect(await result.current.jumpToMonth("2026-09")).toBe(false));
  expect(result.current.jumpError).toContain("still loading");
});

test("cancels a previous account's pending jump", async () => {
  let finish!: (value: any) => void;
  history.fetchNextPage.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
  const { result, rerender } = await ready();
  let pending!: Promise<boolean>;
  act(() => { pending = result.current.jumpToMonth("2026-10"); });
  rerender({ uid: "bob", visible: true });
  await act(async () => { finish(resultFor([11, 10])); expect(await pending).toBe(false); });
  await waitFor(() => expect(getUserWorkoutMonths).toHaveBeenCalledWith("bob", expect.anything()));
});

test("does not discover months until the sheet opens", async () => {
  const view = renderHook(() => useWorkoutHistoryMonthJump("alice", false, history), {
    wrapper: ({ children }: PropsWithChildren) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
  });
  expect(getUserWorkoutMonths).not.toHaveBeenCalled();
  view.unmount();
});

test("loads the initial page when a month is selected before history is available", async () => {
  history.data = undefined;
  history.refetch.mockResolvedValue(resultFor([11]));
  history.fetchNextPage.mockResolvedValue(resultFor([11, 10]));
  const { result } = await ready();
  await act(async () => expect(await result.current.jumpToMonth("2026-10")).toBe(true));
  expect(history.refetch).toHaveBeenCalledTimes(1);
});

test("unmounting stops a pending jump without loading another page", async () => {
  let finish!: (value: any) => void;
  history.fetchNextPage.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
  const { result, unmount } = await ready();
  let pending!: Promise<boolean>;
  act(() => { pending = result.current.jumpToMonth("2026-09"); });
  unmount();
  finish(resultFor([11, 10]));
  expect(await pending).toBe(false);
  expect(history.fetchNextPage).toHaveBeenCalledTimes(1);
});
