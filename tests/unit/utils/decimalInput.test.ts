import { sanitizeDecimalInput } from "@/lib/utils/decimalInput";

test.each([
  ["42", "42"],
  ["42.5", "42.5"],
  ["42.", "42."],
  [".5", ".5"],
  ["42,5", "42.5"],
  ["4.2.5", "4.25"],
  ["42.555", "42.55"],
  ["4a2.5b", "42.5"],
  ["", ""],
])("sanitizeDecimalInput(%p) returns %p", (input, expected) => {
  expect(sanitizeDecimalInput(input)).toBe(expected);
});

test("keeps the number of decimals it is given", () => {
  expect(sanitizeDecimalInput("1.23456", 1)).toBe("1.2");
});
