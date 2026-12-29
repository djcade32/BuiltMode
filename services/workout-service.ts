import { Workout } from "@/functions/src/types/workout";
import { InfinitePage } from "@/hooks/useInfiniteQuery";
import dayjs from "@/lib/dayjs";
import { db, functions } from "@/lib/firebase";
import { handleGetWeekId } from "@/lib/utils/weekId";
import { getWorkoutHistoryMonth, getWorkoutHistoryMonthStart } from "@/lib/utils/workoutHistoryMonths";
import {
  CompleteWorkoutRequest,
  CompleteWorkoutResponse,
  PublishCompletedWorkoutToFeedResponse,
  SharedWorkout,
  WeeklyTargetDays,
} from "@/packages/shared/src";
import { getExerciseId } from "@/packages/shared/src/utils/exerciseRecords";
import type { WorkoutType } from "@builtmode/shared/schemas/workout";
import { completeWorkoutRequestSchema, workoutTypeSchema } from "@builtmode/shared/schemas/workout";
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
 * Demo mode lets you finish and share a workout without saving anything. It only works in
 * development builds, and is turned on with EXPO_PUBLIC_DEMO_MODE=true in .env.
 */
export const isDemoMode = __DEV__ && process.env.EXPO_PUBLIC_DEMO_MODE === "true";

// console.log rather than console.warn, which would also show a yellow banner in the app.
if (isDemoMode) {
  console.log("⚠️  DEMO MODE IS ON: finished and shared workouts will NOT be saved.");
}

/** The sample numbers shown in demo mode once a workout is finished. Change them to suit the demo. */
const DEMO_RESULTS = {
  isOfficialWeek: true,
  activeDaysThisWeek: 4,
  weeklyTargetDays: 4 as WeeklyTargetDays,
  streakWeeks: 7,
  modeScore: 81,
  modeScoreDifference: 3,
};

// Reloading the app resets this, so the demo can be repeated.
let hasFinishedDemoWorkout = false;

/** The demo numbers for the home screen: DEMO_RESULTS, minus the workout's effect until it is finished. */
export const getDemoProgress = () => {
  const { activeDaysThisWeek, weeklyTargetDays, streakWeeks, modeScore, modeScoreDifference } = DEMO_RESULTS;
  const startingScore = modeScore - modeScoreDifference;
  // Like the real app, the streak goes up on the workout that reaches the weekly target.
  const reachesTarget = activeDaysThisWeek === weeklyTargetDays;
  const startingStreak = reachesTarget ? Math.max(0, streakWeeks - 1) : streakWeeks;

  return {
    activeDaysThisWeek: hasFinishedDemoWorkout ? activeDaysThisWeek : Math.max(0, activeDaysThisWeek - 1),
    modeScore: hasFinishedDemoWorkout ? modeScore : startingScore,
    // Home compares the score with last week's to show the change.
    lastWeekModeScore: startingScore,
    streakWeeks: hasFinishedDemoWorkout ? streakWeeks : startingStreak,
    weeklyTargetDays,
  };
};

/** Shows the first weighted set in the workout as a new max weight PR. */
const getDemoRecords = (exercises: CompleteWorkoutRequest["exercises"]): CompleteWorkoutResponse["newRecords"] => {
  for (const exercise of exercises) {
    const exerciseId = getExerciseId(exercise);
    const set = exercise.sets.find(({ weight, reps }) => weight && reps);
    if (exercise.metricType !== "weight_reps" || !exerciseId || !set?.weight) continue;

    const units = exercise.units ?? "lbs";
    // Record scores are stored in kilograms.
    const score = units === "kg" ? set.weight : set.weight * 0.45359237;
    return [{ exerciseId, name: exercise.name, recordType: "maxWeight", record: { score, set, units } }];
  }
  return [];
};

/** Builds the response the server would normally send, dated in the phone's timezone. */
const buildDemoCompleteResponse = ({ sessionId, exercises }: CompleteWorkoutRequest): CompleteWorkoutResponse => {
  const workoutTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const now = dayjs().tz(workoutTimezone);

  return {
    ...DEMO_RESULTS,
    sessionId,
    weekId: handleGetWeekId(now.toDate(), workoutTimezone),
    lockedAt: now.add(5, "minute").format(),
    localDate: now.format(),
    workoutTimezone,
    workoutLocalDate: now.format("YYYY-MM-DD"),
    workoutLocalTime: now.format("HH:mm"),
    workoutLocalDateTimeISO: now.format(),
    workoutLocalDisplayDate: now.format("dddd, MMM D"),
    workoutLocalDisplayTime: now.format("h:mm A"),
    workoutUtcOffsetMinutes: now.utcOffset(),
    photoUrl: null,
    respectCount: 0,
    newRecords: getDemoRecords(exercises),
  };
};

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
  if (isDemoMode) {
    hasFinishedDemoWorkout = true;
    return buildDemoCompleteResponse(parsed.data);
  }

  const workoutResponse = await createWorkoutFunction(parsed.data);
  return workoutResponse.data;
};

export const publishCompletedWorkoutToFeed = async (
  sessionId: string,
  photoUrl: string | null,
  caption: string | null,
): Promise<PublishCompletedWorkoutToFeedResponse> => {
  if (isDemoMode) return { sessionId, feedStatus: "published", alreadyPublished: false, photoUrl: null };

  const publishCompletedWorkoutToFeedFunction = httpsCallable<
    { sessionId: string; photoUrl: string | null; caption: string | null },
    PublishCompletedWorkoutToFeedResponse
  >(functions, "publishCompletedWorkoutToFeed");
  const response = await publishCompletedWorkoutToFeedFunction({ photoUrl, caption, sessionId });
  return response.data;
};

/** Loads a workout someone shared by link. Works for non-friends, unlike reading the workout directly. */
export const getSharedWorkout = async (sessionId: string): Promise<SharedWorkout> => {
  const getSharedWorkoutFunction = httpsCallable<{ sessionId: string }, SharedWorkout>(
    functions,
    "getSharedWorkout",
  );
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

export async function getUserWorkoutMonths(uid: string, signal?: AbortSignal): Promise<string[]> {
  const months: string[] = [];
  let before: Date | undefined;
  while (true) {
    if (signal?.aborted) throw new Error("Month discovery cancelled.");
    const snapshot = await getDocs(
      query(
        collection(db, "workouts"),
        where("uid", "==", uid),
        ...(before ? [where("completedAt", "<", Timestamp.fromDate(before))] : []),
        orderBy("completedAt", "desc"),
        limit(1),
      ),
    );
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
