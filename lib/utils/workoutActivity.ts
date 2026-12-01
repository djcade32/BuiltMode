import dayjs from "@/lib/dayjs";

export function getWorkoutActivityRange(today: string) {
  // Date-only arithmetic keeps historical dates stable across timezone and DST changes.
  const end = dayjs.utc(today);
  const start = end.subtract(27, "day");
  const dates = Array.from({ length: 28 }, (_, index) => start.add(index, "day").format("YYYY-MM-DD"));
  const format = start.year() === end.year() ? "MMMM D" : "MMMM D, YYYY";
  return {
    dates,
    monthIds: [...new Set(dates.map((date) => date.slice(0, 7)))],
    leadingBlanks: (start.day() + 6) % 7,
    label: `${start.format(format)} – ${end.format(format)}`,
  };
}

export function buildWorkoutActivity(today: string, counts: Record<string, number>) {
  const range = getWorkoutActivityRange(today);
  const days = range.dates.map((date) => ({
    date,
    day: Number(date.slice(-2)),
    label: dayjs.utc(date).format("dddd, MMMM D, YYYY"),
    trained: (counts[date] ?? 0) > 0,
    isToday: date === today,
  }));
  const cells = [...Array<null>(range.leadingBlanks).fill(null), ...days];
  while (cells.length % 7) cells.push(null);
  return {
    label: range.label,
    activeDays: days.filter((day) => day.trained).length,
    cells,
  };
}
