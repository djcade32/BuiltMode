import type { Exercise } from "@/packages/shared/src";

/** Runs that are usually one continuous effort. Sprints, hills and shuttles are repeated, so they aren't here. */
const SINGLE_RUN_IDS = new Set(["running-treadmill", "outdoor-running", "trail-running", "tempo-running"]);

/** How many sets an exercise starts with when it is added or its metric changes. */
export function getStartingSetCount({ exerciseId, metricType }: Pick<Exercise, "exerciseId" | "metricType">): number {
  if (metricType === "completion") return 1;
  return exerciseId && SINGLE_RUN_IDS.has(exerciseId) ? 1 : 3;
}
