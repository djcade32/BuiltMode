/**
 * Cleans what a user types into a decimal number field (weight, distance) while keeping
 * in-progress text like "42." so the dot doesn't vanish before they type the next digit.
 * - A comma becomes a dot, since some regions show "," on the decimal keyboard.
 * - Anything that isn't a digit or the first dot is dropped.
 * - At most `maxDecimals` digits are kept after the dot.
 */
export function sanitizeDecimalInput(text: string, maxDecimals = 2): string {
  const digitsAndDots = text.replace(/,/g, ".").replace(/[^\d.]/g, "");
  const [whole, ...afterDot] = digitsAndDots.split(".");

  if (afterDot.length === 0) return whole;

  return `${whole}.${afterDot.join("").slice(0, maxDecimals)}`;
}
