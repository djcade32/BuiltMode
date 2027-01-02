import { breakdownSeconds } from "@/lib/utils/conversions";
import type { ExerciseUnit } from "@/packages/shared/src/types/workout";

/**
 * Average pace, such as "9:10 /mi". Null when the distance or time is missing, and for
 * meters and yards, where time per unit means nothing to a runner.
 */
export function formatPace(
  distance: number | undefined,
  durationSec: number | undefined,
  unit: ExerciseUnit | null | undefined,
): string | null {
  const paceUnit = unit ?? "mi";
  if (!distance || !durationSec || (paceUnit !== "mi" && paceUnit !== "km")) return null;

  const { hours, minutes, seconds } = breakdownSeconds(Math.round(durationSec / distance));
  return `${hours * 60 + minutes}:${seconds < 10 ? "0" : ""}${seconds} /${paceUnit}`;
}
