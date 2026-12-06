/// <reference types="jest" />
import { prepareMilestoneFinalization, prepareModeScoreMilestone } from "../../functions/milestone.js";
import { Timestamp } from "firebase-admin/firestore";
import { db } from "../../lib/firebaseAdmin.js";
import { finalizeWeekAggregate } from "../../scheduled/finalizeExpiredWeeks.js";

jest.mock("../../lib/firebaseAdmin.js", () => ({
  db: { doc: jest.fn(), collection: jest.fn(), runTransaction: jest.fn() },
}));
jest.mock("../../functions/milestone.js", () => ({ prepareMilestoneFinalization: jest.fn(async () => jest.fn()), prepareModeScoreMilestone: jest.fn(async () => jest.fn()) }));
jest.mock("firebase-functions/v2/scheduler", () => ({ onSchedule: jest.fn() }));

const timestamp = (iso: string) => Timestamp.fromDate(new Date(iso));
const now = timestamp("2026-11-30T10:00:00Z");
const aggregatePath = "userWeekAggregates/u1_2026-11-23";

describe("finalizeWeekAggregate", () => {
  let documents: Record<string, any>;
  let tx: { get: jest.Mock; getAll: jest.Mock; update: jest.Mock; set: jest.Mock };

  beforeEach(() => {
    jest.clearAllMocks();
    documents = {
      "users/u1": {
        homeTimezone: "America/New_York", officialWeekStatus: "official",
        currentWeekId: "2026-11-30", weeklyTargetDays: 3,
      },
      "userStats/u1": { modeScore: 70, currentWeekStreak: 4, bestWeekStreak: 4 },
      [aggregatePath]: {
        uid: "u1", weekId: "2026-11-23", isOfficialWeek: true, isDeloadWeek: false,
        weeklyTargetDays: 3, activeDaysThisWeek: 3, metTargetThisWeek: true,
        modeScore: 70, scoreVersion: 2, streakStatus: "active", streakWeeks: 4,
        streakCreditedAt: timestamp("2026-11-25T18:00:00Z"),
        targetMetAt: timestamp("2026-11-25T18:00:00Z"),
        weekEndAt: timestamp("2026-11-30T09:00:00Z"), finalizedAt: null,
      },
    };
    const snapshot = (path: string) => ({
      exists: !!documents[path], id: path.split("/").pop(), data: () => documents[path],
    });
    tx = {
      get: jest.fn(async (path: string) => snapshot(path)),
      getAll: jest.fn(async (...paths: string[]) => paths.map(snapshot)),
      update: jest.fn((path: string, data: object) => Object.assign(documents[path], data)),
      set: jest.fn((path: string, data: object) => {
        documents[path] = { ...documents[path], ...data };
      }),
    };
    (db.doc as jest.Mock).mockImplementation((path) => path);
    (db.collection as jest.Mock).mockImplementation((path) => ({ doc: (id: string) => `${path}/${id}` }));
    (db.runTransaction as jest.Mock).mockImplementation((callback) => callback(tx));
  });

  test("a successful three-day week keeps its score even when rolling activity has expired", async () => {
    // No day markers remain in the rolling window; the weekly aggregate is authoritative.
    expect(await finalizeWeekAggregate(aggregatePath, now)).toEqual({
      status: "finalized", uid: "u1", weekId: "2026-11-23",
    });
    expect(prepareMilestoneFinalization).toHaveBeenCalledWith(tx, expect.objectContaining({ weekId: "2026-11-23" }), now);
    expect(prepareModeScoreMilestone).toHaveBeenCalledWith(tx, expect.objectContaining({ score: 70, scoreVersion: 2, weekId: "2026-11-23" }));
    expect(documents[aggregatePath]).toMatchObject({ modeScore: 70, scoreVersion: 2, streakWeeks: 4 });
    expect(documents["userStats/u1"]).toMatchObject({ modeScore: 70, currentWeekStreak: 4, activity30DayRate: 0 });
    expect(documents["leaderboardEntries/u1"]).toMatchObject({ modeScore: 70, streakWeeks: 4 });
  });

  test("repeated finalization does not change the score or award another streak week", async () => {
    await finalizeWeekAggregate(aggregatePath, now);
    tx.update.mockClear();
    tx.set.mockClear();
    expect(await finalizeWeekAggregate(aggregatePath, now)).toEqual({ status: "skipped", reason: "already_finalized" });
    expect(tx.update).not.toHaveBeenCalled();
    expect(tx.set).not.toHaveBeenCalled();
  });

  test("legacy active weeks with a cleared credit timestamp are not credited twice", async () => {
    documents[aggregatePath].streakCreditedAt = null;
    await finalizeWeekAggregate(aggregatePath, now);
    expect(documents["userStats/u1"].currentWeekStreak).toBe(4);
    expect(documents[aggregatePath].modeScore).toBe(70);
  });

  test("credits an uncredited successful week once as a fallback", async () => {
    Object.assign(documents[aggregatePath], { streakCreditedAt: null, streakStatus: "inactive", scoreVersion: 1 });
    documents["userStats/u1"].currentWeekStreak = 3;
    await finalizeWeekAggregate(aggregatePath, now);
    expect(documents["userStats/u1"]).toMatchObject({ currentWeekStreak: 4, bestWeekStreak: 4, modeScore: 70 });
    expect(documents[aggregatePath]).toMatchObject({ scoreVersion: 2, streakStatus: "active" });
    expect(documents[aggregatePath].streakCreditedAt).not.toBeNull();
  });

  test("recalculates a successful version-one score using version two", async () => {
    documents[aggregatePath].scoreVersion = 1;
    documents[aggregatePath].modeScore = 55;
    documents["userStats/u1"].modeScore = 55;
    await finalizeWeekAggregate(aggregatePath, now);
    expect(documents[aggregatePath]).toMatchObject({ modeScore: 70, scoreVersion: 2 });
  });

  test("uses the ending week's saved target when the user's target has changed", async () => {
    documents["users/u1"].weeklyTargetDays = 5;
    await finalizeWeekAggregate(aggregatePath, now);
    expect(documents["userStats/u1"]).toMatchObject({ modeScore: 70, currentWeekStreak: 4 });
  });

  test("a missed target resets the streak and lowers the score", async () => {
    Object.assign(documents[aggregatePath], {
      activeDaysThisWeek: 2, metTargetThisWeek: false, streakCreditedAt: null, streakStatus: "inactive",
    });
    await finalizeWeekAggregate(aggregatePath, now);
    expect(documents["userStats/u1"]).toMatchObject({ modeScore: 37, currentWeekStreak: 0 });
    expect(documents[aggregatePath]).toMatchObject({ modeScore: 37, scoreVersion: 2, streakStatus: "reset" });
    expect(documents["leaderboardEntries/u1"]).toMatchObject({ modeScore: 37, streakWeeks: 0 });
  });

  test.each([0, 3, 7])("a deload with %i training days preserves the score and streak", async (activeDaysThisWeek) => {
    Object.assign(documents[aggregatePath], { isDeloadWeek: true, activeDaysThisWeek, scoreVersion: 1 });
    await finalizeWeekAggregate(aggregatePath, now);
    expect(documents["userStats/u1"]).toMatchObject({ modeScore: 70, currentWeekStreak: 4 });
    expect(prepareModeScoreMilestone).not.toHaveBeenCalled();
    expect(documents[aggregatePath].scoreVersion).toBe(1); // No recalculation during deload.
    expect(documents["leaderboardEntries/u1"]).toMatchObject({ modeScore: 70, streakWeeks: 4 });
  });

  test("practice weeks do not affect the official score or streak", async () => {
    documents[aggregatePath].isOfficialWeek = false;
    await finalizeWeekAggregate(aggregatePath, now);
    expect(documents["userStats/u1"]).toEqual({ modeScore: 70, currentWeekStreak: 4, bestWeekStreak: 4 });
    expect(tx.set).not.toHaveBeenCalled();
    expect(prepareModeScoreMilestone).not.toHaveBeenCalled();
  });

  test("does not penalize an unfinished week", async () => {
    documents[aggregatePath].weekEndAt = timestamp("2026-12-07T09:00:00Z");
    expect(await finalizeWeekAggregate(aggregatePath, now)).toEqual({ status: "skipped", reason: "week_not_expired" });
    expect(tx.update).not.toHaveBeenCalled();
  });
});
