import dayjs from "@/lib/dayjs";

// Keep discovery, section grouping and jump targets in the same device-local
// calendar used by the existing history screen.
export function getWorkoutHistoryMonth(timestamp: { seconds: number }) {
  const date = dayjs.unix(timestamp.seconds);
  if (!date.isValid()) throw new Error("Invalid workout date.");
  return date.format("YYYY-MM");
}

export function getWorkoutHistoryMonthStart(monthId: string) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(monthId)) throw new Error("Invalid workout month.");
  return dayjs(`${monthId}-01`).startOf("month").toDate();
}

export function formatWorkoutHistoryMonth(monthId: string) {
  return dayjs(getWorkoutHistoryMonthStart(monthId)).format("MMMM YYYY").toUpperCase();
}
