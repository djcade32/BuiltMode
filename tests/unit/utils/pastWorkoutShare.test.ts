import { formatPastWorkoutDate, getPastWorkoutRecords, getWeekAtWorkout } from "@/lib/utils/pastWorkoutShare";
import type { ExerciseRecordHistoryEntry } from "@/packages/shared/src/schemas/exerciseStats";
import type { UserWeekAggregate } from "@/packages/shared/src/types/user";
import { makeExercise } from "../../test-utils/workout-fixtures";

const week = { weekId: "2026-12-14", isOfficialWeek: true, weeklyTargetDays: 3, activeDaysThisWeek: 4, streakWeeks: 6 } as UserWeekAggregate;
const days = ["2026-12-14", "2026-12-16", "2026-12-18", "2026-12-19"];

describe("getWeekAtWorkout", () => {
  it("counts only the days up to the workout and leaves out the later streak", () => {
    expect(getWeekAtWorkout(week, days, "2026-12-16")).toEqual({
      kind: "official", activeDays: 2, targetDays: 3, streakWeeks: 0, weekId: "2026-12-14",
    });
  });

  it("shows the streak from the day the target was met", () => {
    expect(getWeekAtWorkout(week, days, "2026-12-18")).toMatchObject({ activeDays: 3, streakWeeks: 6 });
    expect(getWeekAtWorkout(week, days, "2026-12-19")).toMatchObject({ activeDays: 4, streakWeeks: 6 });
  });

  it("marks practice weeks", () => {
    expect(getWeekAtWorkout({ ...week, isOfficialWeek: false }, days, "2026-12-16")).toEqual({ kind: "practice" });
  });

  it("is null when the week or its days are missing", () => {
    expect(getWeekAtWorkout(null, days, "2026-12-16")).toBeNull();
    expect(getWeekAtWorkout(week, [], "2026-12-16")).toBeNull();
  });
});

describe("getPastWorkoutRecords", () => {
  const entry = (sessionId: string, recordType: string) => ({ sessionId, recordType }) as ExerciseRecordHistoryEntry;
  const bench = makeExercise({ exerciseId: "bench" });
  const records = (sessionId: string, history: ExerciseRecordHistoryEntry[]) =>
    getPastWorkoutRecords(sessionId, [bench], new Map([["bench", history]]));

  it("includes an exercise that beat an earlier record, even if it was beaten again later", () => {
    expect(records("w2", [entry("w1", "maxWeight"), entry("w2", "maxWeight"), entry("w3", "maxWeight")]))
      .toEqual([{ exerciseId: "bench", name: "Bench Press" }]);
  });

  it("leaves out first-ever records and workouts without a record", () => {
    const history = [entry("w1", "maxWeight"), entry("w1", "bestSet"), entry("w2", "bestSet")];
    expect(records("w1", history)).toEqual([]);
    expect(records("w9", history)).toEqual([]);
  });
});

test("adds the year only to dates from other years", () => {
  const today = new Date(2026, 11, 24);
  expect(formatPastWorkoutDate("Thursday, Dec 10", "2026-12-10", today)).toBe("Thursday, Dec 10");
  expect(formatPastWorkoutDate("Wednesday, Dec 10", "2025-12-10", today)).toBe("Wednesday, Dec 10, 2025");
  expect(formatPastWorkoutDate(undefined, undefined, today)).toBeUndefined();
});
