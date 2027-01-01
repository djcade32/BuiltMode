import { Workout } from "@/functions/src/types/workout";
import { InfinitePage } from "@/hooks/useInfiniteQuery";
import { db, functions } from "@/lib/firebase";
import {
  updateExerciseRecordsRequestSchema,
  type ExerciseRecordHistoryEntry,
  type ExerciseStats,
  type UpdateExerciseRecordsRequest,
  type UpdateExerciseRecordsResponse,
} from "@builtmode/shared/schemas/exerciseStats";
import {
  collection,
  doc,
  DocumentData,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  QueryDocumentSnapshot,
  startAfter,
  where,
} from "firebase/firestore";
import { httpsCallable } from "firebase/functions";

type ExerciseParams = { params: { uid: string; exerciseId: string } };

/** The exercise's PRs and totals, or null before it has been logged. */
export const getExerciseStats = async ({ params }: ExerciseParams): Promise<ExerciseStats | null> => {
  const snapshot = await getDoc(doc(db, "users", params.uid, "exerciseStats", params.exerciseId));
  return snapshot.exists() ? (snapshot.data() as ExerciseStats) : null;
};

/** Every PR ever set for the exercise, oldest first. Small enough to read in one go. */
export const getRecordHistory = async ({ params }: ExerciseParams): Promise<ExerciseRecordHistoryEntry[]> => {
  const snapshot = await getDocs(
    query(
      collection(db, "users", params.uid, "exerciseStats", params.exerciseId, "recordHistory"),
      orderBy("achievedAt", "asc"),
    ),
  );
  return snapshot.docs.map((entry) => entry.data() as ExerciseRecordHistoryEntry);
};

type WorkoutCursor = QueryDocumentSnapshot<DocumentData>;

/** The user's workouts that include the exercise, newest first. Needs the workouts index in firestore.indexes.json. */
export const getExerciseWorkouts = async ({
  pageParam,
  params,
  limit: pageSize,
}: {
  pageParam?: WorkoutCursor | null;
  params: { uid: string; exerciseId: string };
  limit: number;
}): Promise<InfinitePage<Workout, WorkoutCursor>> => {
  const snapshot = await getDocs(
    query(
      collection(db, "workouts"),
      where("uid", "==", params.uid),
      where("exerciseIds", "array-contains", params.exerciseId),
      orderBy("completedAt", "desc"),
      ...(pageParam ? [startAfter(pageParam)] : []),
      limit(pageSize),
    ),
  );
  const hasMore = snapshot.docs.length === pageSize;
  return {
    // Voided workouts don't count toward PRs, so they aren't shown either.
    items: snapshot.docs.map((workout) => workout.data() as Workout).filter((workout) => workout.status !== "voided"),
    nextCursor: hasMore ? snapshot.docs[snapshot.docs.length - 1] : null,
    hasMore,
  };
};

type StatsCursor = QueryDocumentSnapshot<DocumentData>;

/** Every exercise the user has logged, most recently trained first. */
export const getExerciseStatsList = async ({
  pageParam,
  params,
  limit: pageSize,
}: {
  pageParam?: StatsCursor | null;
  params: { uid: string };
  limit: number;
}): Promise<InfinitePage<ExerciseStats, StatsCursor>> => {
  const snapshot = await getDocs(
    query(
      collection(db, "users", params.uid, "exerciseStats"),
      orderBy("lastPerformedAt", "desc"),
      ...(pageParam ? [startAfter(pageParam)] : []),
      limit(pageSize),
    ),
  );
  const hasMore = snapshot.docs.length === pageSize;
  return {
    items: snapshot.docs.map((stats) => stats.data() as ExerciseStats),
    nextCursor: hasMore ? snapshot.docs[snapshot.docs.length - 1] : null,
    hasMore,
  };
};

/** The exercises whose latest PR is newest, most recent first. Exercises with no beaten record are left out. */
export const getRecentRecords = async ({ params }: { params: { uid: string; count: number } }): Promise<ExerciseStats[]> => {
  const snapshot = await getDocs(
    query(
      collection(db, "users", params.uid, "exerciseStats"),
      orderBy("latestRecord.achievedAt", "desc"),
      limit(params.count),
    ),
  );
  return snapshot.docs.map((stats) => stats.data() as ExerciseStats);
};

/** The exercises the user has trained in the most workouts. */
export const getMostTrainedExercises = async ({
  params,
}: {
  params: { uid: string; count: number };
}): Promise<ExerciseStats[]> => {
  const snapshot = await getDocs(
    query(collection(db, "users", params.uid, "exerciseStats"), orderBy("totalSessions", "desc"), limit(params.count)),
  );
  return snapshot.docs.map((stats) => stats.data() as ExerciseStats);
};

/** Every exercise the user has logged, most recently trained first. Loaded at once so search covers all of them. */
export const getAllExerciseStats = async ({ params }: { params: { uid: string } }): Promise<ExerciseStats[]> => {
  const snapshot = await getDocs(
    query(collection(db, "users", params.uid, "exerciseStats"), orderBy("lastPerformedAt", "desc")),
  );
  return snapshot.docs.map((stats) => stats.data() as ExerciseStats);
};

/** Removes a mistaken PR, starts the exercise's PRs fresh, or undoes a fresh start. */
export const updateExerciseRecords = async ({
  params,
}: {
  params: UpdateExerciseRecordsRequest;
}): Promise<UpdateExerciseRecordsResponse> => {
  const payload = updateExerciseRecordsRequestSchema.parse(params);
  const update = httpsCallable<UpdateExerciseRecordsRequest, UpdateExerciseRecordsResponse>(
    functions, "updateExerciseRecords",
  );
  return (await update(payload)).data;
};
