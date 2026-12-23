import { formatWorkoutShareMessage } from "@/lib/utils/formatWorkoutShareMessage";
import type { Exercise } from "@/packages/shared/src/types/workout";
const exercise = (values: Partial<Exercise> = {}): Exercise => ({ id: "e1", name: "Bench Press", metricType: "weight_reps", units: "lbs", sets: [{ id: "s1", reps: 10, weight: 135 }], ...values });
const link = "https://links.getbuiltmode.com/workout/session-1";
const format = (exercises: Exercise[]) => formatWorkoutShareMessage({ name: "Upper Body", durationSeconds: 2700, exercises, link });
test("formats a complete message with a date line and one set per line", () => {
  const bench = exercise({ sets: [{ id: "1", reps: 8, weight: 135 }, { id: "2", reps: 6, weight: 155 }] });
  const pushUps = exercise({ name: "Push-Ups", metricType: "reps_only", units: null, sets: [{ id: "3", reps: 20 }] });
  const text = formatWorkoutShareMessage({ name: "Push Day", durationSeconds: 3120, displayDate: "Thursday, Dec 10",
    displayTime: "5:27 AM", exercises: [bench, pushUps], link });
  expect(text).toBe([
    "Check out this workout I just completed! 💪",
    "",
    "Push Day",
    "Thursday, Dec 10 at 5:27 AM · 52 min",
    "",
    "Bench Press",
    "Set 1: 135 lbs x 8",
    "Set 2: 155 lbs x 6",
    "",
    "Push-Ups",
    "Round 1: 20 reps",
    "",
    "Try it in BuiltMode:",
    link,
  ].join("\n"));
});
test("lists matching sets individually instead of collapsing them", () => {
  const item = exercise({ sets: [1, 2, 3].map((id) => ({ id: String(id), reps: 10, weight: 135 })) });
  expect(format([item])).toContain("Bench Press\nSet 1: 135 lbs x 10\nSet 2: 135 lbs x 10\nSet 3: 135 lbs x 10");
});
test("date line shows only the parts it has", () => {
  expect(formatWorkoutShareMessage({ name: "A", displayDate: "Thursday, Dec 10", exercises: [], link })).toContain("\nA\nThursday, Dec 10\n");
  expect(format([])).toContain("\nUpper Body\n45 min\n");
  expect(formatWorkoutShareMessage({ name: "A", exercises: [], link })).toContain("\nA\n\nTry it in BuiltMode:");
});
test("uses legacy set units when exercise units are absent", () => {
  expect(format([exercise({ units: null, sets: [{ id: "1", reps: 5, weight: 80, weightUnit: "kg" }] })])).toContain("Set 1: 80 kg x 5");
});
test.each(["mi", "km", "m", "yd"] as const)("formats distance in %s without conversion", (units) => {
  expect(format([exercise({ metricType: "distance", units, sets: [{ id: "1", distanceMiles: 5, durationSec: 1800 }] })])).toContain(`Attempt 1: 5 ${units} in 30 min`);
});
test("formats reps, duration, time, calories, and zero values", () => {
  expect(format([
    exercise({ name: "Pull-ups", metricType: "reps_only", units: null, sets: [{ id: "1", reps: 8 }] }),
    exercise({ name: "Plank", metricType: "duration", units: null, sets: [{ id: "1", durationSec: 90 }] }),
    exercise({ name: "Sprint", metricType: "time", units: null, sets: [{ id: "1", timeSeconds: 42 }] }),
    exercise({ name: "Row", metricType: "calories", units: null, sets: [{ id: "1", calories: 25 }] }),
    exercise({ sets: [{ id: "1", reps: 1, weight: 0 }] }),
  ])).toContain("Pull-ups\nRound 1: 8 reps\n\nPlank\nRound 1: 1 min 30 sec\n\nSprint\nSet 1: 42 sec\n\nRow\nSet 1: 25 cal\n\nBench Press\nSet 1: 0 lbs x 1");
});
test("shows reps or weight alone when only one was recorded", () => {
  expect(format([exercise({ sets: [{ id: "1", reps: 12 }, { id: "2", weight: 95 }] })])).toContain("Set 1: 12 reps\nSet 2: 95 lbs");
});
test("omits personal notes and handles missing details without inventing values", () => {
  const text = format([exercise({ notes: "Private injury details", sets: [{ id: "1" }] }), exercise({ name: "Empty", sets: [] })]);
  expect(text).not.toContain("Private injury");
  expect(text).not.toMatch(/undefined|NaN/);
  expect(text).toContain("Set 1: details not recorded");
  expect(text).toContain("Empty\nNo sets recorded");
});
test("handles missing name and duration and longer workout durations", () => {
  expect(formatWorkoutShareMessage({ exercises: [], link })).toContain("\nWorkout\n");
  expect(formatWorkoutShareMessage({ durationSeconds: 3671, exercises: [], link })).toContain("1 hr 1 min 11 sec");
});

test("shares supersets in order with a heading and each member's sets", () => {
  const text = format([
    exercise({ id: "a", supersetId: "pair", notes: "Private note" }),
    exercise({ id: "b", name: "Pull-ups", supersetId: "pair", metricType: "reps_only", sets: [{ id: "b1", reps: 8 }] }),
    exercise({ id: "c", name: "Standalone" }),
    exercise({ id: "d", name: "Plank", supersetId: "second", metricType: "duration", sets: [{ id: "d1", durationSec: 30 }] }),
    exercise({ id: "e", name: "Row", supersetId: "second" }),
  ]);
  expect(text).toContain("Superset A · 1 round\nA1 · Bench Press\nSet 1: 135 lbs x 10\nA2 · Pull-ups\nSet 1: 8 reps\n\nStandalone\n");
  expect(text).toContain("Superset B · 1 round\nB1 · Plank\nSet 1: 30 sec\nB2 · Row\nSet 1: 135 lbs x 10");
  expect(text).not.toContain("Private note");
});

test("superset members keep their own set details and plural round counts", () => {
  const text = format([exercise({ supersetId: "pair", sets: [{ id: "1", weight: 10 }, { id: "2", weight: 20 }] }),
    exercise({ id: "b", name: "Row", supersetId: "pair", sets: [{ id: "3" }, { id: "4" }] })]);
  expect(text).toContain("Superset A · 2 rounds");
  expect(text).toContain("A1 · Bench Press\nSet 1: 10 lbs\nSet 2: 20 lbs");
  expect(text).toContain("A2 · Row\nSet 1: details not recorded");
});
test("formats weight + distance with both of its units", () => {
  const sledPush = exercise({ name: "Sled Push", metricType: "weight_distance", units: "kg", distanceUnit: "m",
    sets: [{ id: "1", weight: 100, distanceMiles: 20 }, { id: "2", weight: 100, distanceMiles: 20 }] });
  expect(format([sledPush])).toContain("Sled Push\nSet 1: 100 kg x 20 m\nSet 2: 100 kg x 20 m");
});
test("a completion-only activity says it was completed instead of listing sets", () => {
  expect(format([exercise({ name: "Yoga", metricType: "completion", units: null, sets: [{ id: "1" }] })]))
    .toContain("\nYoga\nCompleted\n");
});
