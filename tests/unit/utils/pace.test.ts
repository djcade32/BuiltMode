import { formatPace } from "@/lib/utils/pace";

test.each([
  [3, 1650, "mi", "9:10 /mi"],
  [5, 1500, "km", "5:00 /km"],
  [3, 1649, undefined, "9:10 /mi"],
  [1, 3725, "mi", "62:05 /mi"],
] as const)("%s in %s seconds (%s) is %s", (distance, seconds, unit, pace) => {
  expect(formatPace(distance, seconds, unit)).toBe(pace);
});

test.each([
  [undefined, 1650, "mi"], [0, 1650, "mi"], [3, undefined, "mi"], [3, 0, "mi"], [400, 90, "m"], [100, 12, "yd"],
] as const)("has no pace for %s in %s seconds (%s)", (distance, seconds, unit) => {
  expect(formatPace(distance, seconds, unit)).toBeNull();
});
