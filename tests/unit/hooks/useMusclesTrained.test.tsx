import { useMusclesTrained } from "@/hooks/progress/useMusclesTrained";
import type { ProgressRange } from "@/lib/utils/progress";
import { getCustomExercises } from "@/services/custom-exercise-service";
import { fetchUserStats } from "@/services/user-service";
import { getWorkoutsSince } from "@/services/workout-service";
import { useUserStore } from "@/stores/user-store";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { makeExercise } from "../../test-utils/workout-fixtures";

jest.mock("@/services/user-service", () => ({ fetchUserStats: jest.fn() }));
jest.mock("@/services/workout-service", () => ({ getWorkoutsSince: jest.fn() }));
jest.mock("@/services/custom-exercise-service", () => ({ getCustomExercises: jest.fn() }));

const id = "a".repeat(64);
let client: QueryClient;
const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={client}>{children}</QueryClientProvider>
);
const show = () => renderHook(({ range }: { range: ProgressRange }) => useMusclesTrained(range), {
  wrapper, initialProps: { range: "12W" as ProgressRange },
});
const setTotal = (totalWorkoutsLogged: number) =>
  jest.mocked(fetchUserStats).mockResolvedValue({ totalWorkoutsLogged } as any);
const refreshStats = () => act(async () => { await client.refetchQueries({ queryKey: ["user-stats"] }); });

beforeEach(() => {
  jest.clearAllMocks();
  useUserStore.setState({ user: { uid: "alice", homeTimezone: "America/New_York" } as any });
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  setTotal(1);
  jest.mocked(getCustomExercises).mockResolvedValue([
    { id, name: "Barn Door Row", type: "strength", metricType: "weight_reps", mainMuscles: ["back"] },
  ]);
  jest.mocked(getWorkoutsSince).mockResolvedValue([
    { exercises: [
      makeExercise({ name: "Barn Door Row", exerciseId: `custom:${id}` }),
      // Nothing was logged for this one, so its muscles don't count.
      makeExercise({ name: "Bench Press", sets: [{ id: "s", weight: 0, reps: 0 } as any] }),
    ] },
  ] as any);
});
afterEach(() => client.clear());

test("counts logged exercises, including custom ones", async () => {
  const { result } = show();
  await waitFor(() => expect(result.current.isPending).toBe(false));
  expect(result.current.data).toEqual([{ muscle: "back", workoutCount: 1 }]);
});

test("reads the workouts again only after another one is logged", async () => {
  const { result } = show();
  await waitFor(() => expect(result.current.isPending).toBe(false));
  await refreshStats();
  expect(fetchUserStats).toHaveBeenCalledTimes(2);
  expect(getWorkoutsSince).toHaveBeenCalledTimes(1);

  setTotal(2);
  await refreshStats();
  await waitFor(() => expect(getWorkoutsSince).toHaveBeenCalledTimes(2));
});

test("All Time has no start, and going back to a range uses what was already read", async () => {
  const { result, rerender } = show();
  await waitFor(() => expect(result.current.isPending).toBe(false));
  expect(jest.mocked(getWorkoutsSince).mock.lastCall).toEqual(["alice", expect.any(Date)]);
  rerender({ range: "ALL" });
  await waitFor(() => expect(getWorkoutsSince).toHaveBeenLastCalledWith("alice", null));
  await waitFor(() => expect(result.current.isPending).toBe(false));
  rerender({ range: "12W" });
  expect(result.current.isPending).toBe(false);
  expect(getWorkoutsSince).toHaveBeenCalledTimes(2);
});

test("a failed read can be retried", async () => {
  jest.mocked(getWorkoutsSince).mockRejectedValueOnce(new Error("offline"));
  const { result } = show();
  await waitFor(() => expect(result.current.isError).toBe(true));
  await act(async () => { await result.current.refetch(); });
  await waitFor(() => expect(result.current.isError).toBe(false));
  expect(result.current.data).toHaveLength(1);
});
