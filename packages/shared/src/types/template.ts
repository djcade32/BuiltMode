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
