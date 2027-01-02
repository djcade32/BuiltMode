import {
  formatRecordGain,
  formatRecordSet,
  formatNumericDate,
  formatShortDate,
  getExerciseDetailsHref,
  getLatestRecordSummary,
  getRecordChartPoints,
  getRecordSummary,
  getRecordValue,
  groupNewRecords,
  summarizeSession,
  getSessionRecordTags,
  getSessionVolumePoints,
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
});

test("past performances are summarised as sets, the top set and a total", () => {
  const text = (parts: ReturnType<typeof summarizeSession>) =>
    parts.map((part) => (part.labelFirst ? `${part.label} ${part.value}` : `${part.value} ${part.label}`)).join(" · ");

  // Ties on weight go to the set with more reps; empty sets are skipped.
  const squat = {
    metricType: "weight_reps" as const,
    units: "lbs" as const,
    sets: [{ id: "a", weight: 185, reps: 8 }, { id: "b", weight: 225, reps: 5 }, { id: "c", weight: 225, reps: 6 }, { id: "d" }],
  };
  expect(text(summarizeSession([squat]))).toBe("3 sets · Top 225 lbs × 6 · 3,955 lbs vol");
  // An exercise logged twice in one workout is summarised once.
  expect(text(summarizeSession([squat, { ...squat, sets: [{ id: "e", weight: 135, reps: 10 }] }]))).toBe(
    "4 sets · Top 225 lbs × 6 · 5,305 lbs vol",
  );

  expect(text(summarizeSession([{ metricType: "reps_only", units: null, sets: [{ id: "a", reps: 12 }] }]))).toBe(
    "1 set · Best 12 reps · 12 reps total",
  );
  expect(
    text(summarizeSession([{ metricType: "duration", units: null, sets: [{ id: "a", durationSec: 60 }, { id: "b", durationSec: 90 }] }])),
  ).toBe("2 sets · Longest 01:30 · 02:30 total");
  expect(
    text(
      summarizeSession([
        { metricType: "weight_distance", units: "lbs", distanceUnit: "yd", sets: [{ id: "a", weight: 90, distanceMiles: 40 }, { id: "b", weight: 90, distanceMiles: 40 }] },
      ]),
    ),
  ).toBe("2 sets · Top 90 lbs × 40 yd · 80 yd total");
  expect(summarizeSession([{ metricType: "weight_reps", units: "lbs", sets: [{ id: "a" }] }])).toEqual([]);
  // Big volumes are shortened so the line fits.
  expect(
    text(summarizeSession([{ metricType: "weight_reps", units: "lbs", sets: Array.from({ length: 7 }, (_, i) => ({ id: `${i}`, weight: 225, reps: 8 })) }])),
  ).toBe("7 sets · Top 225 lbs × 8 · 12.6k lbs vol");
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

test("numeric dates always show a two-digit year", () => {
  expect(formatNumericDate(new Date(2026, 11, 30))).toBe("12/30/26");
  expect(formatNumericDate(new Date(2027, 0, 3))).toBe("1/3/27");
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

test("each exercise's headline record fits the metric it was last logged with", () => {
  const bestSet = record({ score: 225 * KG_PER_LB * (1 + 5 / 30), set: { id: "s", weight: 225, reps: 5 } });
  const maxReps = record({ score: 15, set: { id: "s", reps: 15 }, units: null });
  const records = { bestSet, maxWeight: record({ score: 225 * KG_PER_LB }), maxReps };

  expect(getRecordSummary({ metricType: "weight_reps", records })).toEqual({
    type: "bestSet",
    value: "263",
    unitLabel: "EST. 1RM LBS",
    detail: expect.stringMatching(/^Best set 225 lbs × 5 · Dec 9/),
  });
  // Pull ups last logged as reps only lead with max reps.
  expect(getRecordSummary({ metricType: "reps_only", records })).toMatchObject({ value: "15", unitLabel: "REPS" });
  // A metric with no record of its own falls back to the first record there is.
  expect(getRecordSummary({ metricType: "duration", records: { maxReps } })?.type).toBe("maxReps");
  expect(getRecordSummary({ metricType: "weight_reps", records: {} })).toBeNull();
});

test("the latest record summary shows the record that was last beaten", () => {
  const records = {
    bestSet: record({ score: 119.3, set: { id: "a", weight: 225, reps: 5 }, units: "lbs" }),
    maxWeight: record({ score: 235 * KG_PER_LB, set: { id: "b", weight: 235, reps: 1 }, units: "lbs" }),
  };
  expect(getLatestRecordSummary({ records, latestRecord: { type: "maxWeight", achievedAt: at("2026-12-09T18:00:00Z") } }))
    .toMatchObject({ type: "maxWeight", value: "235", unitLabel: "LBS" });
  // No record beaten yet, or the record type is gone.
  expect(getLatestRecordSummary({ records })).toBeNull();
  expect(getLatestRecordSummary({ records, latestRecord: { type: "maxReps", achievedAt: at("2026-12-09T18:00:00Z") } })).toBeNull();
});

test("weight + distance exercises lead with max weight", () => {
  const sled = {
    maxWeight: record({ score: 90 * KG_PER_LB, set: { id: "s", weight: 90, distanceMiles: 40 }, distanceUnit: "yd" }),
    longestDistance: record({ score: 0.9144 * 40, distanceUnit: "yd" }),
  };
  expect(getRecordSummary({ metricType: "weight_distance", records: sled })).toMatchObject({
    value: "90",
    unitLabel: "LBS",
    detail: expect.stringMatching(/^Max weight 90 lbs × 40 yd · Dec 9/),
  });
});

test("a workout's new PRs are grouped by exercise in record order", () => {
  const squat = (recordType: "maxWeight" | "bestSet", score: number) => ({
    exerciseId: "back-squat",
    name: "Back Squat",
    recordType,
    record: { score, set: { id: "s", weight: 295, reps: 3 }, units: "lbs" as const },
  });
  const groups = groupNewRecords([
    squat("maxWeight", 295 * KG_PER_LB),
    { exerciseId: "pull-ups", name: "Pull Ups", recordType: "maxReps", record: { score: 16, set: { id: "p", reps: 16 }, units: null } },
    squat("bestSet", 295 * KG_PER_LB * (1 + 3 / 30)),
  ]);

  expect(groups).toEqual([
    {
      exerciseId: "back-squat",
      name: "Back Squat",
      records: [
        { type: "bestSet", label: "BEST SET", value: "295 lbs × 3 · est. 1RM 325" },
        { type: "maxWeight", label: "MAX WEIGHT", value: "295 lbs" },
      ],
    },
    { exerciseId: "pull-ups", name: "Pull Ups", records: [{ type: "maxReps", label: "MAX REPS", value: "16 reps" }] },
  ]);
  // Functions deployed before values were sent still name the record.
  expect(groupNewRecords([{ exerciseId: "pull-ups", name: "Pull Ups", recordType: "maxReps" }])[0].records).toEqual([
    { type: "maxReps", label: "MAX REPS", value: "" },
  ]);
});

test("volume points total weight × reps per workout, oldest first, in the latest unit", () => {
  const workout = (sessionId: string, day: number, exercises: any[]) => ({
    sessionId,
    workoutLocalDate: `2026-12-0${day}`,
    completedAt: { seconds: new Date(2026, 11, day).getTime() / 1000 },
    exercises,
  }) as any;
  const bench = (units: "lbs" | "kg", weight: number, reps: number) =>
    ({ exerciseId: "bench", name: "Bench", metricType: "weight_reps", units, sets: [{ id: "a", weight, reps }] });

  const { unit, points } = getSessionVolumePoints([
    // Newest first, as the screen loads them. The latest is in kg, so everything is shown in kg.
    workout("s3", 5, [bench("kg", 100, 5)]),
    // Bench done twice in one workout counts once, added together; other exercises are ignored.
    workout("s2", 3, [bench("lbs", 100, 10), bench("lbs", 100, 10),
      { exerciseId: "squat", name: "Squat", metricType: "weight_reps", units: "kg", sets: [{ id: "b", weight: 140, reps: 5 }] }]),
    // Nothing logged, or logged without weight: no bar.
    workout("s1", 1, [{ ...bench("kg", 0, 0), sets: [{ id: "c" }] }]),
  ], "bench");

  expect(unit).toBe("kg");
  expect(points.map(({ sessionId, value }) => [sessionId, value])).toEqual([["s2", 907], ["s3", 500]]);
  expect(points[0].date).toEqual(new Date(2026, 11, 3));
});

test("a completion-only session is summarized as completed", () => {
  expect(summarizeSession([{ metricType: "completion", units: null, sets: [{ id: "1" }] }]))
    .toEqual([{ value: "Completed", label: "" }]);
});

test("volume leaves out removed sets and workouts before a fresh start", () => {
  const workout = (sessionId: string, day: number, sets: any[]) => ({
    sessionId,
    workoutLocalDate: `2026-12-0${day}`,
    completedAt: { seconds: day, nanoseconds: 0 },
    exercises: [{ exerciseId: "bench", name: "Bench", metricType: "weight_reps", units: "lbs", sets }],
  }) as any;
  const { points } = getSessionVolumePoints([
    workout("s3", 3, [{ id: "a", weight: 2250, reps: 5 }, { id: "b", weight: 100, reps: 5 }]),
    workout("s2", 2, [{ id: "a", weight: 100, reps: 10 }]),
    workout("s1", 1, [{ id: "a", weight: 100, reps: 10 }]),
  ], "bench", { freshStartAt: { seconds: 2, nanoseconds: 0 } as any, removedSets: [{ sessionId: "s3", setId: "a" }] });

  // The same set ID in another workout still counts, as does a workout at the exact start time.
  expect(points.map(({ sessionId, value }) => [sessionId, value])).toEqual([["s2", 1000], ["s3", 500]]);
});

test("shows a run's time with its PR and its average pace with past performances", () => {
  const run = (sets: object[], units = "mi") =>
    summarizeSession([{ metricType: "distance", units, sets }] as any)
      .map(({ value, label, labelFirst }) => (labelFirst ? `${label} ${value}` : `${value} ${label}`)).join(" · ");

  expect(formatRecordSet(record({ set: { id: "s", distanceMiles: 3, durationSec: 1650 }, units: "mi" }))).toBe("3 mi in 27:30");
  expect(run([{ id: "a", distanceMiles: 2, durationSec: 1064 }, { id: "b", distanceMiles: 2, durationSec: 1050 }]))
    .toBe("2 sets · 4 mi total · 8:49 /mi pace");
  // One attempt has no time, so there is no honest average.
  expect(run([{ id: "a", distanceMiles: 2, durationSec: 1064 }, { id: "b", distanceMiles: 3 }]))
    .toBe("2 sets · Longest 3 mi · 5 mi total");
  expect(run([{ id: "a", distanceMiles: 400, durationSec: 90 }], "m")).toBe("1 set · Longest 400 m · 400 m total");
});
