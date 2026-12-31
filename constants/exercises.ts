// The list lives in the shared package so Cloud Functions use the same exercise IDs as the app.
export {
  EXERCISES,
  EXERCISES_GROUPED,
  getAllowedMetricTypes,
  getCatalogExercise,
  MUSCLE_GROUPS,
} from "@/packages/shared/src/utils/exerciseCatalog";
export type { MuscleGroup } from "@/packages/shared/src/utils/exerciseCatalog";
