import { buildWorkoutActivity, getWorkoutActivityRange } from "@/lib/utils/workoutActivity";

test("shows exactly 28 days ending today with Monday-first alignment", () => {
  const range = getWorkoutActivityRange("2026-11-30");
  expect(range.dates).toHaveLength(28);
  expect(range.dates[0]).toBe("2026-11-03");
  expect(range.dates[27]).toBe("2026-11-30");
  expect(range.leadingBlanks).toBe(1);
  expect(range.label).toBe("November 3 – November 30");
  const activity = buildWorkoutActivity("2026-11-30", {});
  expect(activity.cells).toHaveLength(35);
  expect(activity.cells[0]).toBeNull();
  expect(activity.cells[28]?.isToday).toBe(true);
});

test("counts workout days once and ignores workouts outside the window", () => {
  const activity = buildWorkoutActivity("2026-11-30", {
    "2026-11-02": 1, "2026-11-03": 3, "2026-11-04": 0,
    "2026-11-29": 1, "2026-12-01": 2,
  });
  expect(activity.activeDays).toBe(2);
  expect(activity.cells.find((day) => day?.isToday)?.trained).toBe(false);
});

test("crosses year boundaries and requests both months", () => {
  const range = getWorkoutActivityRange("2027-01-10");
  expect(range.monthIds).toEqual(["2026-12", "2027-01"]);
  expect(range.dates[0]).toBe("2026-12-14");
  expect(range.label).toBe("December 14, 2026 – January 10, 2027");
  expect(buildWorkoutActivity("2027-01-10", {}).cells).toHaveLength(28);
});

test.each(["2024-03-10", "2026-11-02"])("keeps consecutive date keys across DST: %s", (today) => {
  const { dates } = getWorkoutActivityRange(today);
  expect(new Set(dates).size).toBe(28);
  dates.slice(1).forEach((date, index) => {
    expect(Date.parse(date) - Date.parse(dates[index])).toBe(86_400_000);
  });
});

test("includes leap day", () => {
  expect(getWorkoutActivityRange("2024-03-01").dates).toContain("2024-02-29");
});
