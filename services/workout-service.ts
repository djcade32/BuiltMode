import { Workout } from "@/functions/src/types/workout";
import { InfinitePage } from "@/hooks/useInfiniteQuery";
import { db, functions } from "@/lib/firebase";
import { getWorkoutHistoryMonth, getWorkoutHistoryMonthStart } from "@/lib/utils/workoutHistoryMonths";
import {
  CompleteWorkoutRequest,
  CompleteWorkoutResponse,
  PublishCompletedWorkoutToFeedResponse,
  SharedWorkout,
} from "@/packages/shared/src";
import { completeWorkoutRequestSchema, workoutTypeSchema } from "@builtmode/shared/schemas/workout";
import type { WorkoutType } from "@builtmode/shared/schemas/workout";
import {
  collection,
  doc,
  DocumentData,
  getCountFromServer,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  QueryDocumentSnapshot,
  startAfter,
  Timestamp,
  where,
} from "firebase/firestore";
import { httpsCallable } from "firebase/functions";

/**
 * The function `createCompleteWorkout` sends a request to complete a workout using Firebase Cloud
 * Functions.
 * @param {CompleteWorkoutRequest} workout - The `workout` parameter in the `createCompleteWorkout`
 * function is of type `CompleteWorkoutRequest`. This parameter likely contains the details and data
 * necessary to create a complete workout. It is passed to the `createWorkoutFunction` to initiate the
 * process of completing the workout.
 * @returns The function `createCompleteWorkout` is returning a Promise that resolves to a
 * `CompleteWorkoutResponse` object.
 */
export const createCompleteWorkout = async (workout: CompleteWorkoutRequest): Promise<CompleteWorkoutResponse> => {
  const createWorkoutFunction = httpsCallable<CompleteWorkoutRequest, CompleteWorkoutResponse>(
    functions,
    "completeWorkout",
  );
  const parsed = completeWorkoutRequestSchema.safeParse(workout);
  if (!parsed.success) {
    const fields = [...new Set(parsed.error.issues.map((issue) => issue.path.join(".")))].join(", ");
    throw new Error(`Please check these workout fields before completing: ${fields}.`);
  }
  const workoutResponse = await createWorkoutFunction(parsed.data);
  return workoutResponse.data;
};

export const publishCompletedWorkoutToFeed = async (
  sessionId: string,
  photoUrl: string | null,
  caption: string | null,
): Promise<PublishCompletedWorkoutToFeedResponse> => {
  const publishCompletedWorkoutToFeedFunction = httpsCallable<
    { sessionId: string; photoUrl: string | null; caption: string | null },
    PublishCompletedWorkoutToFeedResponse
  >(functions, "publishCompletedWorkoutToFeed");
  const response = await publishCompletedWorkoutToFeedFunction({ photoUrl, caption, sessionId });
  return response.data;
};

/** Loads a workout someone shared by link. Works for non-friends, unlike reading the workout directly. */
export const getSharedWorkout = async (sessionId: string): Promise<SharedWorkout> => {
  const getSharedWorkoutFunction = httpsCallable<{ sessionId: string }, SharedWorkout>(functions, "getSharedWorkout");
  const response = await getSharedWorkoutFunction({ sessionId });
  return response.data;
};

export type FirestoreTimestamp = {
  seconds: number;
  nanoseconds: number;
};

type WorkoutCursor = QueryDocumentSnapshot<DocumentData>;

export const getUserWorkouts = async ({
  pageParam,
  params,
  limit: pageSize,
}: {
  pageParam?: WorkoutCursor | null;
  params: { uid: string };
  limit: number;
}): Promise<InfinitePage<Workout, WorkoutCursor>> => {
  try {
    const workoutsRef = collection(db, "workouts");

    const workoutsQuery = pageParam
      ? query(
          workoutsRef,
          where("uid", "==", params.uid),
          orderBy("completedAt", "desc"),
          startAfter(pageParam),
          limit(pageSize),
        )
      : query(workoutsRef, where("uid", "==", params.uid), orderBy("completedAt", "desc"), limit(pageSize));

    const snapshot = await getDocs(workoutsQuery);

    const items: Workout[] = snapshot.docs.map((doc) => ({
      ...(doc.data() as Workout),
    }));

    const hasMore = snapshot.docs.length === pageSize;
    const nextCursor = hasMore ? snapshot.docs[snapshot.docs.length - 1] : null;

    return {
      items,
      nextCursor,
      hasMore,
    };
  } catch (error) {
    console.error("error fetching user workouts: ", error);
    throw error;
  }
};

/**
 * The user's workouts from one calendar day, in the order they were completed.
 * `date` is YYYY-MM-DD, the same key the workout calendar counts each day by.
 */
export async function getWorkoutsByDate(uid: string, date: string): Promise<Workout[]> {
  const snapshot = await getDocs(
    query(collection(db, "workouts"), where("uid", "==", uid), where("localDateKey", "==", date)),
  );
  // Sorted here because sorting in the query would need its own Firestore index.
  return snapshot.docs
    .map((workout) => workout.data() as Workout)
    .sort((a, b) => a.completedAt.seconds - b.completedAt.seconds);
}

/** Every workout the user completed since `since` (or ever, when null). */
export async function getWorkoutsSince(uid: string, since: Date | null): Promise<Workout[]> {
  const snapshot = await getDocs(query(
    collection(db, "workouts"),
    where("uid", "==", uid),
    ...(since ? [where("completedAt", ">=", Timestamp.fromDate(since))] : []),
    // Matches the order of the existing uid + completedAt index, so no new index is needed.
    orderBy("completedAt", "desc"),
  ));
  return snapshot.docs.map((workout) => workout.data() as Workout);
}

export async function getUserWorkoutMonths(uid: string, signal?: AbortSignal): Promise<string[]> {
  const months: string[] = [];
  let before: Date | undefined;
  while (true) {
    if (signal?.aborted) throw new Error("Month discovery cancelled.");
    const snapshot = await getDocs(query(
      collection(db, "workouts"),
      where("uid", "==", uid),
      ...(before ? [where("completedAt", "<", Timestamp.fromDate(before))] : []),
      orderBy("completedAt", "desc"),
      limit(1),
    ));
    if (signal?.aborted) throw new Error("Month discovery cancelled.");
    if (!snapshot.docs.length) return months;
    const month = getWorkoutHistoryMonth(snapshot.docs[0].data().completedAt);
    if (months.length && month >= months[months.length - 1]) {
      throw new Error("Unable to read older workout months.");
    }
    months.push(month);
    // Skip the rest of this month instead of reading every workout in it.
    before = getWorkoutHistoryMonthStart(month);
  }
}

export const getWorkoutBySessionId = async ({
  params,
}: {
  params: { sessionId: string };
}): Promise<Workout | undefined> => {
  const workoutDoc = doc(db, `workouts/${params.sessionId}`);
  const fetchedDoc = await getDoc(workoutDoc);

  if (fetchedDoc.exists()) {
    return {
      ...(fetchedDoc.data() as Workout),
    };
  }
};

export const getPendingPublishWorkouts = async ({
  uid,
  completedBefore,
}: {
  uid: string;
  completedBefore: Date;
}) => {
  const q = query(
    collection(db, "workouts"),
    where("uid", "==", uid),
    where("status", "==", "completed"),
    where("feedStatus", "==", "pending_publish"),
    where("completedAt", "<=", Timestamp.fromDate(completedBefore)),
    orderBy("completedAt", "asc"),
    limit(5),
  );

  const snapshot = await getDocs(q);

  return snapshot.docs.map((doc) => ({
    id: doc.id,
    ...doc.data(),
  }));
};

/**
 * How many workouts of each type the user completed since `since`, an ISO date (or ever, when null).
 * Uses count queries, so it reads no workout documents. Needs the workouts
 * uid + workoutType + completedAt index in firestore.indexes.json.
 */
export const getWorkoutTypeCounts = async ({
  params,
}: {
  params: { uid: string; since: string | null };
}): Promise<Record<WorkoutType, number>> => {
  const { uid, since } = params;
  const counts = await Promise.all(
    workoutTypeSchema.options.map(async (workoutType) => {
      const snapshot = await getCountFromServer(
        query(
          collection(db, "workouts"),
          where("uid", "==", uid),
          where("workoutType", "==", workoutType),
          ...(since ? [where("completedAt", ">=", Timestamp.fromDate(new Date(since)))] : []),
        ),
      );
      return [workoutType, snapshot.data().count] as const;
    }),
  );
  return Object.fromEntries(counts) as Record<WorkoutType, number>;
};
