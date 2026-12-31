import { getCatalogExercise, MUSCLE_GROUPS, type MuscleGroup } from "@/constants/exercises";
import type { CustomExercise } from "@/packages/shared/src/schemas/custom-exercise";
import { toCustomExerciseId } from "@/packages/shared/src/utils/exerciseRecords";

/** Broader groups for the radar chart, in the order it draws them. */
const BODY_AREAS = ["chest", "shoulders", "arms", "legs", "core", "back"] as const;
type BodyArea = (typeof BODY_AREAS)[number];

const AREA_BY_MUSCLE: Record<MuscleGroup, BodyArea> = {
  chest: "chest",
  back: "back",
  shoulders: "shoulders",
  biceps: "arms",
  triceps: "arms",
  forearms: "arms",
  core: "core",
  glutes: "legs",
  quads: "legs",
  hamstrings: "legs",
  calves: "legs",
};

/** With fewer trained areas, the radar chart is only a line. */
const MIN_RADAR_AREAS = 3;

export type MuscleChart = "body" | "bars" | "radar";

export type WorkoutMuscles = {
  /** Most sets first. A set counts once for each of its exercise's main muscles. */
  main: { muscle: MuscleGroup; setCount: number }[];
  /** Muscles that only helped. Never repeats a main muscle. */
  supporting: MuscleGroup[];
  /** Every area, trained or not. A set counts once per area, even when it trains two of its muscles. */
  areas: { area: BodyArea; setCount: number }[];
};

/**
 * The muscles a workout trained, from its logged exercises. Null when no main muscle is known,
 * as for a run. Custom exercises count when the user has picked their muscles.
 */
export function getWorkoutMuscles(
  exercises: { exerciseId: string | null; setCount: number }[],
  customExercises: CustomExercise[] = [],
): WorkoutMuscles | null {
  const customMuscles = new Map(
    customExercises.map(({ id, mainMuscles }) => [toCustomExerciseId(id), mainMuscles]),
  );
  const setCounts = new Map<MuscleGroup, number>();
  const areaSetCounts = new Map<BodyArea, number>();
  const helpers = new Set<MuscleGroup>();

  for (const { exerciseId, setCount } of exercises) {
    if (!exerciseId || setCount <= 0) continue;
    const catalogExercise = getCatalogExercise(exerciseId);
    const mainMuscles = catalogExercise?.mainMuscles ?? customMuscles.get(exerciseId) ?? [];
    mainMuscles.forEach((muscle) => setCounts.set(muscle, (setCounts.get(muscle) ?? 0) + setCount));
    new Set(mainMuscles.map((muscle) => AREA_BY_MUSCLE[muscle])).forEach((area) =>
      areaSetCounts.set(area, (areaSetCounts.get(area) ?? 0) + setCount));
    catalogExercise?.supportingMuscles?.forEach((muscle) => helpers.add(muscle));
  }
  if (!setCounts.size) return null;

  // Starting from MUSCLE_GROUPS keeps ties in the same order every time.
  return {
    main: MUSCLE_GROUPS.filter((muscle) => setCounts.has(muscle))
      .map((muscle) => ({ muscle, setCount: setCounts.get(muscle)! }))
      .sort((a, b) => b.setCount - a.setCount),
    supporting: MUSCLE_GROUPS.filter((muscle) => helpers.has(muscle) && !setCounts.has(muscle)),
    areas: BODY_AREAS.map((area) => ({ area, setCount: areaSetCounts.get(area) ?? 0 })),
  };
}

/** The charts that suit the workout, in the order tapping the share card goes through them. */
export function getMuscleCharts({ areas }: WorkoutMuscles): MuscleChart[] {
  const trainedAreas = areas.filter(({ setCount }) => setCount > 0).length;
  return trainedAreas >= MIN_RADAR_AREAS ? ["body", "bars", "radar"] : ["body", "bars"];
}
