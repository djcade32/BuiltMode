/// <reference types="jest" />
import { Exercise } from "@builtmode/shared/types/workout";
import { ExerciseStats } from "@builtmode/shared/schemas/exerciseStats";
import { Timestamp } from "firebase-admin/firestore";
import { applyWorkoutToExerciseStats, getWorkoutExerciseIds } from "../../firestore/exerciseStats.js";

const bench = (id: string, sets: Exercise["sets"]): Exercise => ({
  id, exerciseId: "bench-press", name: "Bench Press", metricType: "weight_reps", units: "lbs", sets,
});

const apply = (statsById: Map<string, ExerciseStats>, sessionId: string, exercises: Exercise[], ms: number) =>
  applyWorkoutToExerciseStats(statsById, { uid: "alice", sessionId, completedAt: Timestamp.fromMillis(ms), exercises });

describe("applyWorkoutToExerciseStats", () => {
  test("stores first-ever records without announcing them", () => {
    const statsById = new Map<string, ExerciseStats>();
    const { newRecords } = apply(statsById, "s1", [bench("row", [{ id: "a", weight: 225, reps: 5 }])], 1000);

    expect(newRecords).toEqual([]);
    expect(statsById.get("bench-press")).toMatchObject({
      uid: "alice",
      exerciseId: "bench-press",
      totalSessions: 1,
      lastSessionId: "s1",
      records: {
        maxWeight: { set: { id: "a", weight: 225, reps: 5 }, units: "lbs", sessionId: "s1" },
        bestSet: { set: { id: "a" }, sessionId: "s1" },
      },
    });
  });

  test("reports only records that beat the previous best", () => {
    const statsById = new Map<string, ExerciseStats>();
    apply(statsById, "s1", [bench("row", [{ id: "a", weight: 225, reps: 5 }])], 1000);

    // Heavier single, but a lower estimated 1RM than 225 x 5.
    const { newRecords } = apply(statsById, "s2", [bench("row", [{ id: "b", weight: 235, reps: 1 }])], 2000);

    expect(newRecords).toEqual([
      {
        exerciseId: "bench-press",
        name: "Bench Press",
        recordType: "maxWeight",
        record: { score: expect.any(Number), set: { id: "b", weight: 235, reps: 1 }, units: "lbs" },
      },
    ]);
    const stats = statsById.get("bench-press")!;
    expect(stats.totalSessions).toBe(2);
    expect(stats.records.maxWeight?.sessionId).toBe("s2");
    expect(stats.records.bestSet?.sessionId).toBe("s1");
  });

  test("latestRecord is set only when a record is beaten, and kept when none is", () => {
    const statsById = new Map<string, ExerciseStats>();
    apply(statsById, "s1", [bench("row", [{ id: "a", weight: 225, reps: 5 }])], 1000);
    // First-ever sets are records, not PRs.
    expect(statsById.get("bench-press")?.latestRecord).toBeUndefined();

    apply(statsById, "s2", [bench("row", [{ id: "b", weight: 235, reps: 1 }])], 2000);
    expect(statsById.get("bench-press")?.latestRecord).toEqual({ type: "maxWeight", achievedAt: Timestamp.fromMillis(2000) });

    // A lighter workout beats nothing, so the last PR stays.
    apply(statsById, "s3", [bench("row", [{ id: "c", weight: 135, reps: 5 }])], 3000);
    expect(statsById.get("bench-press")?.latestRecord).toEqual({ type: "maxWeight", achievedAt: Timestamp.fromMillis(2000) });
  });

  test("history keeps first-ever and beaten records, and skips records that were not beaten", () => {
    const statsById = new Map<string, ExerciseStats>();
    const first = apply(statsById, "s1", [bench("row", [{ id: "a", weight: 225, reps: 5 }])], 1000);
    expect(first.recordHistory.map(({ exerciseId, entry }) => [exerciseId, entry.recordType, entry.sessionId]))
      .toEqual([["bench-press", "maxWeight", "s1"], ["bench-press", "bestSet", "s1"]]);
    expect(first.recordHistory[0].entry).toMatchObject({ set: { id: "a" }, units: "lbs", score: 225 * 0.45359237 });

    const second = apply(statsById, "s2", [bench("row", [{ id: "b", weight: 235, reps: 1 }])], 2000);
    expect(second.recordHistory.map(({ entry }) => entry.recordType)).toEqual(["maxWeight"]);

    const third = apply(statsById, "s3", [bench("row", [{ id: "c", weight: 135, reps: 5 }])], 3000);
    expect(third.recordHistory).toEqual([]);
  });

  test("an exercise repeated in one workout writes one history entry per record type", () => {
    const { recordHistory } = apply(new Map(), "s1", [
      bench("first", [{ id: "a", weight: 135, reps: 10 }]),
      bench("second", [{ id: "b", weight: 185, reps: 5 }]),
    ], 1000);
    expect(recordHistory.filter(({ entry }) => entry.recordType === "maxWeight")).toEqual([
      expect.objectContaining({ entry: expect.objectContaining({ set: expect.objectContaining({ id: "b" }) }) }),
    ]);
  });

  test("an exercise repeated in one workout counts once and keeps its best set", () => {
    const statsById = new Map<string, ExerciseStats>();
    apply(statsById, "s1", [
      bench("first", [{ id: "a", weight: 135, reps: 10 }]),
      bench("second", [{ id: "b", weight: 185, reps: 5 }]),
    ], 1000);

    const stats = statsById.get("bench-press")!;
    expect(stats.totalSessions).toBe(1);
    expect(stats.records.maxWeight?.set.id).toBe("b");
  });

  test("weighted and bodyweight versions of one exercise keep separate record types", () => {
    const statsById = new Map<string, ExerciseStats>();
    const pullUps = (metricType: Exercise["metricType"], sets: Exercise["sets"]): Exercise =>
      ({ id: "row", exerciseId: "pull-ups", name: "Pull Ups", metricType, units: metricType === "weight_reps" ? "lbs" : null, sets });

    apply(statsById, "s1", [pullUps("reps_only", [{ id: "a", reps: 12 }])], 1000);
    apply(statsById, "s2", [pullUps("weight_reps", [{ id: "b", weight: 25, reps: 8 }])], 2000);

    const stats = statsById.get("pull-ups")!;
    expect(Object.keys(stats.records).sort()).toEqual(["bestSet", "maxReps", "maxWeight"]);
    expect(stats.metricType).toBe("weight_reps");
  });
});

test("workout exercise IDs are unique and fall back to the name slug", () => {
  const exercises: Exercise[] = [
    bench("one", []),
    bench("two", []),
    { id: "legacy", name: "Back Squat", metricType: "weight_reps", units: "lbs", sets: [] },
    { id: "emoji", name: "💪", metricType: "reps_only", units: null, sets: [] },
  ];
  expect(getWorkoutExerciseIds(exercises)).toEqual(["bench-press", "back-squat"]);
});

test("weight + distance records keep their distance unit", () => {
  const statsById = new Map<string, ExerciseStats>();
  const sledPush: Exercise = {
    id: "row", exerciseId: "sled-push", name: "Sled Push", metricType: "weight_distance", units: "lbs",
    distanceUnit: "m", sets: [{ id: "a", weight: 180, distanceMiles: 25 }],
  };
  apply(statsById, "s1", [sledPush], 1000);

  expect(statsById.get("sled-push")!.records).toMatchObject({
    maxWeight: { units: "lbs", distanceUnit: "m", set: { id: "a" } },
    longestDistance: { units: "lbs", distanceUnit: "m", score: 25 },
  });
  // Other metrics never write a distanceUnit field.
  apply(statsById, "s2", [bench("row", [{ id: "b", weight: 225, reps: 5 }])], 2000);
  expect(statsById.get("bench-press")!.records.maxWeight).not.toHaveProperty("distanceUnit");
});

describe("record settings", () => {
  test("the first workout after a fresh start sets a new baseline, and the setting is kept", () => {
    const statsById = new Map<string, ExerciseStats>();
    apply(statsById, "s1", [bench("row", [{ id: "a", weight: 225, reps: 5 }])], 1000);
    const freshStartAt = Timestamp.fromMillis(1500);
    statsById.set("bench-press", { ...statsById.get("bench-press")!, records: {}, freshStartAt });

    // Lighter than before the fresh start, and not announced because it is a baseline.
    expect(apply(statsById, "s2", [bench("row", [{ id: "b", weight: 135, reps: 5 }])], 2000).newRecords).toEqual([]);
    expect(statsById.get("bench-press")).toMatchObject({ freshStartAt, records: { maxWeight: { sessionId: "s2" } } });

    const { newRecords } = apply(statsById, "s3", [bench("row", [{ id: "c", weight: 145, reps: 5 }])], 3000);
    expect(newRecords.map(({ recordType }) => recordType)).toEqual(["maxWeight", "bestSet"]);
    expect(statsById.get("bench-press")?.freshStartAt).toEqual(freshStartAt);
  });

  test("a rebuild skips removed sets only in the workout they were removed from", () => {
    const statsById = new Map<string, ExerciseStats>();
    const settings = new Map([["bench-press", { removedSets: [{ sessionId: "s1", setId: "a" }] }]]);
    const run = (sessionId: string, weight: number, ms: number) => applyWorkoutToExerciseStats(statsById, {
      uid: "alice", sessionId, completedAt: Timestamp.fromMillis(ms), exercises: [bench("row", [{ id: "a", weight, reps: 5 }])],
    }, settings);
    run("s1", 2250, 1000);
    run("s2", 225, 2000);

    expect(statsById.get("bench-press")).toMatchObject({
      totalSessions: 2, records: { maxWeight: { sessionId: "s2" } }, removedSets: [{ sessionId: "s1", setId: "a" }],
    });
  });
});
