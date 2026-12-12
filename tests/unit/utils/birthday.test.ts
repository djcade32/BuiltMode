import { getAge, isValidBirthday } from "@/packages/shared/src/utils/birthday";

test.each([
  ["1995-06-14", true],
  ["2000-02-29", true],
  ["1900-01-01", true],
  ["2001-02-29", false],
  ["1995-13-01", false],
  ["1899-12-31", false],
  ["1995-6-14", false],
  ["1995-06-14T00:00:00Z", false],
  ["", false],
])("%s is a valid birthday: %s", (birthday, valid) => {
  expect(isValidBirthday(birthday)).toBe(valid);
});

test.each([
  ["the day before", "2013-12-13", "2026-12-12", 12],
  ["on the birthday", "2013-12-12", "2026-12-12", 13],
  ["the day after", "2013-12-11", "2026-12-12", 13],
  ["Feb 29, on Feb 28 of a regular year", "2012-02-29", "2025-02-28", 12],
  ["Feb 29, on Mar 1 of a regular year", "2012-02-29", "2025-03-01", 13],
  ["a future date", "2030-01-01", "2026-12-12", -4],
])("age %s", (_, birthday, today, age) => {
  expect(getAge(birthday, today)).toBe(age);
});
