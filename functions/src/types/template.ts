import { Exercise, WorkoutType } from "@builtmode/shared/types/workout";
import { Timestamp } from "firebase-admin/firestore";

export type Template = {
  id: string;
  uid: string;

  // Authoritative time
  completedAt: Timestamp;

  // User content
  name: string;
  workoutType?: WorkoutType;
  notes?: string;
  exercises: Exercise[];

  /** Days Home offers this template on. ISO weekdays: 1 is Monday and 7 is Sunday. */
  weekdays?: number[];

  // Meta
  createdAt: Timestamp;
  updatedAt: Timestamp;
};
