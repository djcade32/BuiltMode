import dayjs from "@/lib/dayjs";
import { getRangeStartWeekId, ProgressRange } from "@/lib/utils/progress";
import { isCrewWeekCounted, isFullCrewWeek } from "@builtmode/shared";
import type { CrewProgress, CrewProgressWeek, CrewWeekStatus } from "@builtmode/shared";

/** More weeks than this are grouped by month, so bars and cells stay wide enough to read. */
const MAX_WEEKLY_COLUMNS = 12;

export type CrewChartBar = {
  key: string;
  label: string;
  /** Share of counted weekly targets that were met, 0 to 1. */
  value: number;
  /** Drawn in gold. Weekly bars earn it when everyone counted met their target. */
  isHighlighted: boolean;
  detail: string;
};

/** How a grid cell is colored. "some" and "most" are only used by monthly cells. */
export type CrewCellLevel = "met" | "most" | "some" | "missed" | "deload" | "notCounted";

export type CrewGridCell = { key: string; level: CrewCellLevel; detail: string };
export type CrewGridRow = { uid: string; displayName: string; cells: CrewGridCell[] };

export type CrewProgressView = {
  unit: "week" | "month";
  /** Percent of counted weekly targets met, or null when no week counted. */
  targetsMetPercent: number | null;
  /** Weeks when every counted member met their target. These are the weeks that build the crew streak. */
  fullWeeks: number;
  countedWeeks: number;
  bars: CrewChartBar[];
  /** How many grid columns fit on screen. Any more are reached by swiping. */
  visibleColumns: number;
  rows: CrewGridRow[];
};

/** One column of the chart and grid: a single week, or every week in a month. */
type Period = { key: string; label: string; name: string; weeks: CrewProgressWeek[] };

const WEEK_CELLS: Record<CrewWeekStatus, { level: CrewCellLevel; note: string }> = {
  met: { level: "met", note: "Met target" },
  missed: { level: "missed", note: "Missed target" },
  deload: { level: "deload", note: "Deload week" },
  practice: { level: "notCounted", note: "Not counted" },
};

/** The weeks in the range, counting back from the crew's latest finished week. */
function getWeeksInRange(weeks: CrewProgressWeek[], range: ProgressRange): CrewProgressWeek[] {
  const latest = weeks[weeks.length - 1];
  if (!latest) return [];
  const startWeekId = getRangeStartWeekId(range, latest.weekId);
  return startWeekId ? weeks.filter((week) => week.weekId >= startWeekId) : weeks;
}

function toWeekPeriod(week: CrewProgressWeek): Period {
  const monday = dayjs(week.weekId);
  return { key: week.weekId, label: monday.format("M/D"), name: `Week of ${monday.format("MMM D")}`, weeks: [week] };
}

function getMonthPeriods(weeks: CrewProgressWeek[]): Period[] {
  // A week belongs to the month its Monday falls in.
  const monthIds = [...new Set(weeks.map((week) => week.weekId.slice(0, 7)))];
  return monthIds.map((monthId) => {
    const month = dayjs(`${monthId}-01`);
    return {
      key: monthId,
      label: month.format("MMM"),
      name: month.format("MMM YYYY"),
      weeks: weeks.filter((week) => week.weekId.startsWith(monthId)),
    };
  });
}

function getVisibleColumns(range: ProgressRange, columnCount: number): number {
  if (range === "4W") return 4;
  // A year can touch 13 calendar months, which still fit. Only All Time scrolls.
  return range === "1Y" ? Math.max(MAX_WEEKLY_COLUMNS, columnCount) : MAX_WEEKLY_COLUMNS;
}

/** Adds up how many member-weeks counted, and how many of them met the target. */
function sumTargets(weeks: CrewProgressWeek[]) {
  return {
    met: weeks.reduce((total, week) => total + week.summary.membersMetTarget, 0),
    counted: weeks.reduce((total, week) => total + week.summary.membersCounted, 0),
  };
}

function getBar(period: Period, unit: "week" | "month"): CrewChartBar {
  const { met, counted } = sumTargets(period.weeks);
  const result = unit === "week" ? `${met} of ${counted} met target` : `${met} of ${counted} weekly targets met`;
  return {
    key: period.key,
    label: period.label,
    value: counted === 0 ? 0 : met / counted,
    isHighlighted: unit === "month" || (counted > 0 && met === counted),
    detail: `${period.name} · ${counted === 0 ? "Nobody was counted" : result}`,
  };
}

function getWeekCell(period: Period, uid: string): { level: CrewCellLevel; note: string } {
  // No status means the member joined the crew after this week.
  const status = period.weeks[0].statuses[uid];
  return status ? WEEK_CELLS[status] : { level: "notCounted", note: "Not counted" };
}

/** Deload and practice weeks are left out, so recovery never makes a month look worse. */
function getMonthCell(period: Period, uid: string): { level: CrewCellLevel; note: string } {
  const statuses = period.weeks.map((week) => week.statuses[uid]);
  const met = statuses.filter((status) => status === "met").length;
  const counted = met + statuses.filter((status) => status === "missed").length;
  if (counted === 0) return { level: "notCounted", note: "Not counted" };

  const note = `${met} of ${counted} ${counted === 1 ? "week" : "weeks"} met`;
  const share = met / counted;
  if (share === 1) return { level: "met", note };
  if (share > 0.5) return { level: "most", note };
  return { level: share > 0 ? "some" : "missed", note };
}

/** Everything the crew progress screen shows for the chosen range. */
export function getCrewProgressView(progress: CrewProgress, range: ProgressRange): CrewProgressView {
  const weeks = getWeeksInRange(progress.weeks, range);
  const unit = weeks.length <= MAX_WEEKLY_COLUMNS ? "week" : "month";
  const periods = unit === "week" ? weeks.map(toWeekPeriod) : getMonthPeriods(weeks);

  const { met, counted } = sumTargets(weeks);
  // A week with too few counted members pauses the crew streak, so it's left out here too.
  const countedWeeks = weeks.filter((week) => isCrewWeekCounted(week.summary));

  return {
    unit,
    targetsMetPercent: counted === 0 ? null : Math.round((met / counted) * 100),
    fullWeeks: countedWeeks.filter((week) => isFullCrewWeek(week.summary)).length,
    countedWeeks: countedWeeks.length,
    bars: periods.map((period) => getBar(period, unit)),
    visibleColumns: getVisibleColumns(range, periods.length),
    rows: progress.members.map(({ uid, displayName }) => ({
      uid,
      displayName,
      cells: periods.map((period) => {
        const { level, note } = unit === "week" ? getWeekCell(period, uid) : getMonthCell(period, uid);
        return { key: period.key, level, detail: `${displayName} · ${period.name} · ${note}` };
      }),
    })),
  };
}
