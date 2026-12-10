import {
  formatRecordGain,
  formatRecordSet,
  formatSessionSets,
  formatShortDate,
  getExerciseDetailsHref,
  getRecordChartPoints,
  getRecordValue,
  getSessionRecordTags,
} from "@/lib/utils/exerciseRecordDisplay";
import type { ExerciseRecord, ExerciseRecordHistoryEntry } from "@/packages/shared/src/schemas/exerciseStats";

const KG_PER_LB = 0.45359237;
const at = (iso: string) => ({ seconds: new Date(iso).getTime() / 1000, nanoseconds: 0 }) as any;

const record = (overrides: Partial<ExerciseRecord>): ExerciseRecord => ({
  score: 0,
  set: { id: "set-1" },
  units: "lbs",
  sessionId: "session-1",
  achievedAt: at("2026-12-09T12:00:00Z"),
  ...overrides,
});

const entry = (overrides: Partial<ExerciseRecordHistoryEntry>): ExerciseRecordHistoryEntry => ({
  ...record(overrides),
  recordType: "maxWeight",
  ...overrides,
});

test("record values are shown in the unit they were logged in", () => {
  const bench = record({ score: 225 * KG_PER_LB * (1 + 5 / 30), set: { id: "s", weight: 225, reps: 5 } });
  expect(getRecordValue("bestSet", bench)).toBe(263);
  expect(getRecordValue("maxWeight", record({ score: 100, units: "kg" }))).toBe(100);
  expect(getRecordValue("longestDistance", record({ score: 0.9144 * 40, units: "lbs", distanceUnit: "yd" }))).toBe(40);
});

test("chart points convert older PRs to the current record's unit", () => {
  const current = record({ score: 110, units: "kg", achievedAt: at("2026-12-02T12:00:00Z") });
  const history = [
    entry({ score: 225 * KG_PER_LB, units: "lbs", achievedAt: at("2026-11-01T12:00:00Z") }),
    entry({ score: 110, units: "kg", achievedAt: at("2026-12-02T12:00:00Z") }),
    entry({ recordType: "bestSet", score: 999 }),
  ];
  const points = getRecordChartPoints("maxWeight", current, history);
  expect(points.map((point) => point.value)).toEqual([102.1, 110]);
  expect(formatRecordGain("maxWeight", points, "kg")).toBe("+7.9 kg");
});

test("the chart falls back to the current record before any history exists", () => {
  const current = record({ score: 100, units: "kg" });
  expect(getRecordChartPoints("maxWeight", current, []).map((point) => point.value)).toEqual([100]);
  expect(formatRecordGain("maxWeight", [{ date: new Date(), value: 100 }], "kg")).toBeNull();
});

test("sets are summarised for record cards and past performances", () => {
  expect(formatRecordSet(record({ set: { id: "s", weight: 225, reps: 5 } }))).toBe("225 lbs × 5");
  expect(formatRecordSet(record({ set: { id: "s", weight: 90, distanceMiles: 40 }, distanceUnit: "yd" }))).toBe(
    "90 lbs × 40 yd",
  );
  expect(
    formatSessionSets({
      metricType: "weight_reps",
      units: "lbs",
      sets: [{ id: "a", weight: 185, reps: 8 }, { id: "b", weight: 225, reps: 5 }, { id: "c" }],
    }),
  ).toBe("185×8  225×5 lbs");
  expect(formatSessionSets({ metricType: "reps_only", units: null, sets: [{ id: "a", reps: 12 }] })).toBe("12 reps");
});

test("past performances are tagged with the PRs set in that workout", () => {
  const history = [
    entry({ sessionId: "a", recordType: "maxWeight" }),
    entry({ sessionId: "a", recordType: "bestSet" }),
    entry({ sessionId: "b", recordType: "maxWeight" }),
  ];
  expect(getSessionRecordTags("a", history)).toEqual(["BEST SET PR", "MAX WEIGHT PR"]);
  expect(getSessionRecordTags("c", history)).toEqual([]);
});

test("short dates drop the year only for this year", () => {
  const today = new Date(2026, 11, 10);
  expect(formatShortDate(new Date(2026, 11, 9), today)).toBe("Dec 9");
  expect(formatShortDate(new Date(2025, 0, 3), today)).toBe("Jan 3, 2025");
});

test("exercise links use the same ID the server stores PRs under", () => {
  expect(getExerciseDetailsHref({ name: "Bench Press", exerciseId: "bench-press", metricType: "weight_reps" })).toEqual({
    pathname: "/exercise/[exerciseId]",
    params: { exerciseId: "bench-press", name: "Bench Press", metricType: "weight_reps" },
  });
  // Exercises added without saving fall back to a slug of their name.
  expect(getExerciseDetailsHref({ name: "Farmer’s Carry", metricType: "weight_distance" })?.params.exerciseId).toBe(
    "farmers-carry",
  );
  expect(getExerciseDetailsHref({ name: "💪", metricType: "reps_only" })).toBeNull();
});
