import { getCrewProgressView } from "@/lib/crews/progress";
import type { CrewProgress, CrewProgressWeek, CrewWeekStatus } from "@builtmode/shared";
import dayjs from "dayjs";

const FIRST_WEEK = "2025-01-06";
const weekIdAt = (index: number) => dayjs(FIRST_WEEK).add(index, "week").format("YYYY-MM-DD");

/** A week where `statuses` holds everyone in the crew at the time. */
const week = (weekId: string, statuses: Record<string, CrewWeekStatus>): CrewProgressWeek => {
  const counted = Object.values(statuses).filter((status) => status === "met" || status === "missed");
  return {
    weekId,
    statuses,
    summary: { membersCounted: counted.length, membersMetTarget: counted.filter((status) => status === "met").length },
  };
};
const crew = (weeks: CrewProgressWeek[]): CrewProgress => ({
  name: "The Iron Crew",
  members: [{ uid: "norman", displayName: "Norman" }, { uid: "dante", displayName: "Dante" }],
  weeks,
});
const weeksOf = (count: number) => Array.from({ length: count }, (_, index) => week(weekIdAt(index), { norman: "met", dante: "met" }));

test("totals leave out deload and practice, and full weeks need two counted members", () => {
  const view = getCrewProgressView(crew([
    week(weekIdAt(0), { norman: "met", dante: "practice" }),
    week(weekIdAt(1), { norman: "met", dante: "missed" }),
    week(weekIdAt(2), { norman: "deload", dante: "deload" }),
    week(weekIdAt(3), { norman: "met", dante: "met" }),
  ]), "12W");
  expect(view).toMatchObject({ unit: "week", targetsMetPercent: 80, fullWeeks: 1, countedWeeks: 2 });
  expect(view.bars.map((bar) => bar.isHighlighted)).toEqual([true, false, false, true]);
  expect(view.bars[2].detail).toBe("Week of Jan 20 · Nobody was counted");
});

test("shows each member's week, and not counted for weeks before they joined", () => {
  const { rows } = getCrewProgressView(crew([
    week(weekIdAt(0), { norman: "missed" }),
    week(weekIdAt(1), { norman: "deload", dante: "met" }),
  ]), "4W");
  expect(rows[0].cells.map((cell) => cell.level)).toEqual(["missed", "deload"]);
  expect(rows[1].cells.map((cell) => cell.level)).toEqual(["notCounted", "met"]);
  expect(rows[0].cells[1].detail).toBe("Norman · Week of Jan 13 · Deload week");
});

test.each([["4W", 4, "week", 4], ["12W", 12, "week", 12]] as const)("%s shows the latest %i weeks", (range, count, unit, visible) => {
  const view = getCrewProgressView(crew(weeksOf(60)), range);
  expect(view).toMatchObject({ unit, visibleColumns: visible });
  expect(view.bars).toHaveLength(count);
  expect(view.bars[count - 1].key).toBe(weekIdAt(59));
});

test("groups long ranges by month, and only All Time needs scrolling", () => {
  const year = getCrewProgressView(crew(weeksOf(120)), "1Y");
  expect(year.unit).toBe("month");
  expect(year.visibleColumns).toBeGreaterThanOrEqual(year.bars.length);

  const all = getCrewProgressView(crew(weeksOf(120)), "ALL");
  expect(all.visibleColumns).toBe(12);
  expect(all.bars.length).toBeGreaterThan(12);
});

test("keeps weekly cells on long ranges until there are more than 12 weeks", () => {
  expect(getCrewProgressView(crew(weeksOf(12)), "ALL").unit).toBe("week");
  expect(getCrewProgressView(crew(weeksOf(13)), "ALL").unit).toBe("month");
});

test("shades months by the share of counted weeks met, ignoring deloads", () => {
  // January 2025 has four Mondays from the 6th; February has four more.
  const january: CrewWeekStatus[] = ["met", "met", "met", "deload"];
  const february: CrewWeekStatus[] = ["met", "met", "met", "missed"];
  const march: CrewWeekStatus[] = ["met", "missed", "missed", "missed", "missed"];
  const statuses = [...january, ...february, ...march, "missed" as const];
  const view = getCrewProgressView(
    crew(statuses.map((status, index) => week(weekIdAt(index), { norman: status, dante: "practice" }))), "ALL");
  expect(view.rows[0].cells.map((cell) => cell.level)).toEqual(["met", "most", "some", "missed"]);
  expect(view.rows[0].cells[0].detail).toBe("Norman · Jan 2025 · 3 of 3 weeks met");
  expect(view.rows[1].cells[0].level).toBe("notCounted");
});

test("handles a crew with no finished weeks", () => {
  expect(getCrewProgressView(crew([]), "ALL")).toMatchObject({ targetsMetPercent: null, countedWeeks: 0, bars: [] });
});
