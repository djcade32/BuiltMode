import { Exercise, WorkoutType } from "./workout.js";

export type SaveAsTemplateRequest = {
  overwriteTemplateId?: string;
  id: string;
  workoutType?: WorkoutType;
  notes?: string;
  exercises: Exercise[];
  name: string;
};

export type SaveAsTemplateResponse = {
  id: string;
  workoutType?: WorkoutType;
  notes?: string;
  exercises: Exercise[];
  name: string;
};

export type SetTemplateDaysRequest = {
  id: string;
  /** ISO weekdays: 1 is Monday and 7 is Sunday. An empty list clears the template's days. */
  weekdays: number[];
};
