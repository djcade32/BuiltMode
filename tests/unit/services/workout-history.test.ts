import { getUserWorkoutMonths, getUserWorkouts, getWorkoutsByDate } from "@/services/workout-service";
import { formatWorkoutHistoryMonth, getWorkoutHistoryMonth, getWorkoutHistoryMonthStart } from "@/lib/utils/workoutHistoryMonths";
import { getDocs, limit, orderBy, where } from "firebase/firestore";

jest.unmock("@/services/workout-service");
jest.mock("@builtmode/shared/schemas/workout", () => ({ completeWorkoutRequestSchema: {} }));


const snapshot = (date?: Date) => ({ docs: date ? [{ data: () => ({ completedAt: { seconds: date.getTime() / 1000 } }) }] : [] });
beforeEach(() => { jest.clearAllMocks(); jest.mocked(getDocs).mockReset(); });

test("discovers populated months while skipping gaps and the remaining workouts in each month", async () => {
  jest.mocked(getDocs)
    .mockResolvedValueOnce(snapshot(new Date(2026, 10, 15)) as any)
    .mockResolvedValueOnce(snapshot(new Date(2026, 7, 10)) as any)
    .mockResolvedValueOnce(snapshot(new Date(2025, 11, 31)) as any)
    .mockResolvedValueOnce(snapshot() as any);
  expect(await getUserWorkoutMonths("friend-123")).toEqual(["2026-11", "2026-08", "2025-12"]);
  expect(getDocs).toHaveBeenCalledTimes(4);
  expect(limit).toHaveBeenCalledWith(1);
  expect(where).toHaveBeenCalledWith("uid", "==", "friend-123");
  expect(where).toHaveBeenCalledWith("completedAt", "<", new Date(2026, 10, 1));
  expect(where).toHaveBeenCalledWith("completedAt", "<", new Date(2026, 7, 1));
  expect(orderBy).toHaveBeenCalledWith("completedAt", "desc");
});

test("returns no month options for empty histories", async () => {
  jest.mocked(getDocs).mockResolvedValueOnce(snapshot() as any);
  expect(await getUserWorkoutMonths("alice")).toEqual([]);
});

test("propagates month lookup failures instead of returning incomplete options", async () => {
  jest.mocked(getDocs).mockResolvedValueOnce(snapshot(new Date(2026, 10, 1)) as any).mockRejectedValueOnce(new Error("permission-denied"));
  await expect(getUserWorkoutMonths("blocked-user")).rejects.toThrow("permission-denied");
});

test("honors cancellation between month requests", async () => {
  const controller = new AbortController();
  jest.mocked(getDocs).mockImplementationOnce(async () => {
    controller.abort();
    return snapshot(new Date(2026, 10, 1)) as any;
  });
  await expect(getUserWorkoutMonths("alice", controller.signal)).rejects.toThrow("cancelled");
  expect(getDocs).toHaveBeenCalledTimes(1);
});

test("does not loop indefinitely if discovery stops moving backward", async () => {
  jest.mocked(getDocs).mockResolvedValue(snapshot(new Date(2026, 10, 1)) as any);
  await expect(getUserWorkoutMonths("alice")).rejects.toThrow("older workout months");
  expect(getDocs).toHaveBeenCalledTimes(2);
});

test("pagination errors propagate so callers can retry", async () => {
  jest.spyOn(console, "error").mockImplementation(() => {});
  jest.mocked(getDocs).mockRejectedValueOnce(new Error("offline"));
  await expect(getUserWorkouts({ params: { uid: "alice" }, limit: 20 })).rejects.toThrow("offline");
  jest.restoreAllMocks();
});

test("discovery and grouping agree at a local month boundary", () => {
  const boundary = getWorkoutHistoryMonthStart("2026-11");
  expect(getWorkoutHistoryMonth({ seconds: boundary.getTime() / 1000 })).toBe("2026-11");
  expect(getWorkoutHistoryMonth({ seconds: boundary.getTime() / 1000 - 1 })).toBe("2026-10");
  expect(formatWorkoutHistoryMonth("2026-11")).toBe("NOVEMBER 2026");
  expect(() => getWorkoutHistoryMonthStart("2026-13")).toThrow();
});

test("finds one user's workouts for a day, in the order they were completed", async () => {
  const workout = (sessionId: string, seconds: number) => ({ data: () => ({ sessionId, completedAt: { seconds } }) });
  jest.mocked(getDocs).mockResolvedValueOnce({ docs: [workout("evening", 200), workout("morning", 100)] } as any);
  const workouts = await getWorkoutsByDate("alice", "2026-11-03");
  expect(workouts.map(({ sessionId }) => sessionId)).toEqual(["morning", "evening"]);
  expect(where).toHaveBeenCalledWith("uid", "==", "alice");
  expect(where).toHaveBeenCalledWith("localDateKey", "==", "2026-11-03");
});
