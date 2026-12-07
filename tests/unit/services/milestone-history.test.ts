import { getMilestoneHistory, getWorkoutMilestones } from "@/services/milestone-service";
import { collection, documentId, getDocs, limit, orderBy, startAfter, where } from "firebase/firestore";
jest.unmock("@/services/milestone-service");
jest.mock("@/lib/firebase", () => ({ db: {}, functions: {} }));
jest.mock("firebase/firestore", () => ({
  collection: jest.fn(), doc: jest.fn(), documentId: jest.fn(() => "__name__"), getDocFromServer: jest.fn(),
  getDocs: jest.fn(), limit: jest.fn(), orderBy: jest.fn(), query: jest.fn(), startAfter: jest.fn(), where: jest.fn(),
}));
const entry = (threshold: number, achievedAt = 100) => ({
  id: `activity_days_${threshold}`,
  data: () => ({ type: "activity_days_milestone", threshold, weekId: "2026-11-30", achievedAt,
    expiresAt: 1, dismissedAt: 1, sharedAt: null, feedItemId: null }),
});
beforeEach(() => { jest.clearAllMocks(); jest.mocked(getDocs).mockReset(); });
test("includes expired and dismissed history with stable date/ID ordering", async () => {
  jest.mocked(getDocs).mockResolvedValue({ docs: [entry(50), entry(25), entry(10, 90)] } as any);
  const page = await getMilestoneHistory("alice", 2);
  expect(page.items.map((item) => item.id)).toEqual(["activity_days_50", "activity_days_25"]);
  expect(page.nextCursor).toEqual({ achievedAt: 100, id: "activity_days_25" });
  expect(collection).toHaveBeenCalledWith(expect.anything(), "users", "alice", "milestones");
  expect(orderBy).toHaveBeenCalledWith("achievedAt", "desc");
  expect(documentId).toHaveBeenCalled();
  expect(orderBy).toHaveBeenCalledWith("__name__", "desc");
  expect(limit).toHaveBeenCalledWith(3);
  expect(where).not.toHaveBeenCalled();
});
test("the next page uses both cursor fields and terminates without an extra page", async () => {
  jest.mocked(getDocs).mockResolvedValue({ docs: [entry(10, 90)] } as any);
  const page = await getMilestoneHistory("alice", 2, { achievedAt: 100, id: "activity_days_25" });
  expect(startAfter).toHaveBeenCalledWith(100, "activity_days_25");
  expect(page.nextCursor).toBeNull();
});
test("empty account IDs do not query Firestore", async () => {
  expect(await getMilestoneHistory("")).toEqual({ items: [], nextCursor: null });
  expect(getDocs).not.toHaveBeenCalled();
});
test("lookup errors propagate instead of masquerading as empty history", async () => {
  jest.mocked(getDocs).mockRejectedValue(new Error("offline"));
  await expect(getMilestoneHistory("alice")).rejects.toThrow("offline");
});

test("workout lookup scopes milestones to the owner and completed session", async () => {
  jest.mocked(getDocs).mockResolvedValue({ docs: [entry(25)] } as any);
  expect(await getWorkoutMilestones("alice", "session-123")).toHaveLength(1);
  expect(collection).toHaveBeenCalledWith(expect.anything(), "users", "alice", "milestones");
  expect(where).toHaveBeenCalledWith("workoutSessionId", "==", "session-123");
});
test("workout lookup skips missing sessions and propagates failures", async () => {
  expect(await getWorkoutMilestones("alice", "")).toEqual([]);
  expect(getDocs).not.toHaveBeenCalled();
  jest.mocked(getDocs).mockRejectedValue(new Error("offline"));
  await expect(getWorkoutMilestones("alice", "session")).rejects.toThrow("offline");
});
