// lib/dayjs.ts
import dayjs, { type Dayjs } from "dayjs";
import isoWeek from "dayjs/plugin/isoWeek";
import relativeTime from "dayjs/plugin/relativeTime";
import timezone from "dayjs/plugin/timezone";
import utc from "dayjs/plugin/utc";

dayjs.extend(utc);
dayjs.extend(timezone);
dayjs.extend(relativeTime);
dayjs.extend(isoWeek);

/** How many minutes a time zone is ahead of UTC at a given moment. */
function getUtcOffset(date: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
  }).formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((part) => part.type === type)?.value);

  const localTime = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return Math.round((localTime - date.getTime()) / 60_000);
}

/**
 * Replaces dayjs's own tz(), which formats the date as text and reads it back with new Date().
 * Phones can't read that text, so every time zone became UTC.
 */
dayjs.extend((_options, DayjsClass) => {
  DayjsClass.prototype.tz = function (this: Dayjs, timeZone: string, keepLocalTime?: boolean) {
    if (keepLocalTime) return dayjs.tz(this.format("YYYY-MM-DDTHH:mm:ss.SSS"), timeZone);

    const zoned = this.utcOffset(getUtcOffset(this.toDate(), timeZone));
    // dayjs keeps the time zone here for later calls such as startOf().
    Object.assign((zoned as Dayjs & { $x: object }).$x, { $timezone: timeZone });
    return zoned;
  };
});

export default dayjs;
