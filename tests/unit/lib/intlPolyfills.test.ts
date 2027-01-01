import { execFileSync } from "child_process";
import { readFileSync } from "fs";
import ts from "typescript";

const TIMEZONES = ["America/New_York", "America/Los_Angeles", "Asia/Tokyo"];

/** Runs the real polyfill file in Node, because Jest can't load its packages, and returns what `expression` gives. */
function runWithPolyfills(expression: string, phoneTimeZone: string | null = "America/New_York") {
  const source = readFileSync("lib/intl-polyfills.ts", "utf8").replace(
    'import { getCalendars } from "expo-localization";',
    `const getCalendars = () => [{ timeZone: ${JSON.stringify(phoneTimeZone)} }];`,
  );
  const script = `
    ${ts.transpile(source, { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 })}
    if (!Intl.DateTimeFormat.__addTZData) throw new Error("The polyfill isn't in use");
    console.log(JSON.stringify(${expression}));
  `;
  return JSON.parse(execFileSync("node", ["--input-type=module", "--eval", script], { encoding: "utf8" }));
}

// If the time zone data loads before the polyfill, it's dropped and every time zone becomes UTC.
it.each([
  ["summer", "2026-07-01T23:30:00Z", ["7/1/26, 19:30", "7/1/26, 16:30", "7/2/26, 08:30"]],
  ["winter", "2026-12-31T23:30:00Z", ["12/31/26, 18:30", "12/31/26, 15:30", "1/1/27, 08:30"]],
])("shows local times in %s", (_season, date, expected) => {
  const localTimes = runWithPolyfills(`${JSON.stringify(TIMEZONES)}.map((timeZone) =>
    new Date("${date}").toLocaleString("en-US", { timeZone, dateStyle: "short", timeStyle: "short", hourCycle: "h23" }))`);
  expect(localTimes).toEqual(expected);
});

describe("dates shown without a time zone", () => {
  // 9 PM on January 31 in New York.
  const monthAndDay = `new Date("2027-02-01T02:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric" })`;

  it("use the phone's time zone", () => {
    expect(runWithPolyfills(monthAndDay, "America/New_York")).toBe("Jan 31");
    expect(runWithPolyfills(monthAndDay, "Asia/Tokyo")).toBe("Feb 1");
  });

  it.each(["GMT", null])("stay in UTC without crashing when the phone reports %s", (phoneTimeZone) => {
    expect(runWithPolyfills(monthAndDay, phoneTimeZone)).toBe("Feb 1");
  });
});
