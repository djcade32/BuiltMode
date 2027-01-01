import dayjs from "@/lib/dayjs";
import { getWeekId } from "@builtmode/shared";

const toLocal = (date: string, timezone: string) => dayjs(new Date(date)).tz(timezone);

describe("dayjs time zones", () => {
  beforeEach(() => {
    // Phones can't read a formatted date back with new Date(), which is how dayjs's own tz() works.
    jest.spyOn(Date.prototype, "toLocaleString").mockReturnValue("unreadable date");
  });

  afterEach(() => jest.restoreAllMocks());

  it.each([
    ["America/New_York", "2026-12-31 19:20 -05:00"],
    ["America/Los_Angeles", "2026-12-31 16:20 -08:00"],
    ["Europe/London", "2027-01-01 00:20 +00:00"],
    ["Asia/Kolkata", "2027-01-01 05:50 +05:30"],
  ])("converts a time to %s", (timezone, expected) => {
    const local = toLocal("2027-01-01T00:20:00Z", timezone);
    expect(local.format("YYYY-MM-DD HH:mm Z")).toBe(expected);
    expect(local.toISOString()).toBe("2027-01-01T00:20:00.000Z");
  });

  it("uses summer time on the right side of a clock change", () => {
    expect(toLocal("2026-03-08T06:59:00Z", "America/New_York").format("HH:mm Z")).toBe("01:59 -05:00");
    expect(toLocal("2026-03-08T07:00:00Z", "America/New_York").format("HH:mm Z")).toBe("03:00 -04:00");
  });

  it("keeps the time zone when finding the start of a day", () => {
    const startOfDay = toLocal("2027-01-01T00:20:00Z", "America/New_York").startOf("day");
    expect(startOfDay.toISOString()).toBe("2026-12-31T05:00:00.000Z");
  });

  it("starts the week on Monday at 4 AM local time", () => {
    expect(getWeekId(new Date("2027-01-04T08:59:00Z"), "America/New_York")).toBe("2026-12-28");
    expect(getWeekId(new Date("2027-01-04T09:00:00Z"), "America/New_York")).toBe("2027-01-04");
  });
});
