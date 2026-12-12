/** Birthdays are calendar dates like "1995-06-14", so they never shift with timezones. */
export const MINIMUM_AGE = 13;

const EARLIEST_BIRTHDAY = "1900-01-01";

/** True for a real calendar date since 1900. Does not check age. */
export function isValidBirthday(birthday: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(birthday) || birthday < EARLIEST_BIRTHDAY) return false;
  const date = new Date(`${birthday}T00:00:00Z`);
  // JavaScript rolls dates like Feb 30 over to March, so check the date survives.
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === birthday;
}

/** Full years between two "YYYY-MM-DD" dates. Feb 29 birthdays count from Mar 1 in other years. */
export function getAge(birthday: string, today: string): number {
  const years = Number(today.slice(0, 4)) - Number(birthday.slice(0, 4));
  const hadBirthdayThisYear = today.slice(5) >= birthday.slice(5);
  return hadBirthdayThisYear ? years : years - 1;
}
