import { z } from "zod";
import type { RecordType } from "../utils/exerciseRecords.js";
import type { DistanceUnit, ExerciseUnit } from "../types/workout.js";

export const getYearRecapRequestSchema = z.object({ year: z.number().int().min(2026).max(2100) }).strict();
export type GetYearRecapRequest = z.infer<typeof getYearRecapRequestSchema>;

export type RecapWeek = { weekId: string; result: "met" | "missed" | "deload" };

/** Dates are local "YYYY-MM-DD" keys. */
export type YearRecap = {
  year: number;
  /** The first official week, or the first workout for someone who has had no official week. */
  startDateKey: string;
  /** Every official week, oldest first. */
  weeks: RecapWeek[];
  /** Null when the target changed during the year. */
  weeklyTargetDays: number | null;
  /** Days with a workout, oldest first. */
  activeDateKeys: string[];
  workouts: number;
  /** `weekday` is 0 for Sunday. */
  topWeekday: { weekday: number; days: number };
  /** `month` is 1 for January. */
  strongestMonth: { month: number; days: number };
  /** Weeks on target in a row. Deload weeks fall inside a streak without counting toward it. */
  bestStreak: { weeks: number; startWeekId: string; endWeekId: string } | null;
  /** The streak still running when the year ended. */
  endingStreak: number;
  /** How many times the user missed a week, or several in a row. */
  slips: number;
  /** The slips the user recovered from by hitting a later week. */
  comebacks: { missedWeeks: number; backWeekId: string }[];
  trainingSeconds: number;
  sets: number;
  exercises: number;
  topExercise: { name: string; sessions: number } | null;
  longestWorkout: { seconds: number; dateKey: string } | null;
  /** Exercises that beat a PR, counted once per workout. */
  recordCount: number;
  biggestGain: RecapGain | null;
};

export type RecapGain = {
  name: string;
  type: RecordType;
  units: ExerciseUnit | null;
  distanceUnit?: DistanceUnit;
  /** Each PR in the year, oldest first. Scores are in kg, meters, seconds or reps. */
  points: { dateKey: string; score: number }[];
};

/** `none` means the user has no workouts that year. */
export type GetYearRecapResponse = { status: "ready"; recap: YearRecap } | { status: "not_ready" } | { status: "none" };
