import { normalizeExerciseUnits } from "@builtmode/shared";
import { ExerciseRecordHistoryEntry, ExerciseStats } from "@builtmode/shared/schemas/exerciseStats";
import { GetYearRecapResponse, getYearRecapRequestSchema } from "@builtmode/shared/schemas/yearRecap";
import { Timestamp } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/v2/https";
import { db } from "../lib/firebaseAdmin.js";
import { assertAccountActive } from "../services/accountDeletionGuard.js";
import { buildYearRecap, ExerciseRecordHistory } from "../services/yearRecap.js";
import { UserDoc } from "../types/user.js";
import { UserWeekAggregate, Workout } from "../types/workout.js";
import { handleGetLocalDateKey, handleGetWeekId } from "../utils/weekId.js";

const DAY_MS = 24 * 60 * 60 * 1000;

/** The signed-in user's year. It is calculated on request, so a corrected workout or PR shows up right away. */
export async function handleGetYearRecap(uid: string, input: unknown, now = new Date()): Promise<GetYearRecapResponse> {
  const parsed = getYearRecapRequestSchema.safeParse(input);
  if (!parsed.success) throw new HttpsError("invalid-argument", "Invalid recap year.");
  const { year } = parsed.data;

  await assertAccountActive(uid);
  const user = (await db.doc(`users/${uid}`).get()).data() as UserDoc | undefined;
  if (!user?.homeTimezone) throw new HttpsError("not-found", "User not found.");
  const { homeTimezone } = user;

  // The year's last week runs into January, and is only final once it has closed.
  if (handleGetWeekId(now, homeTimezone) <= `${year}-12-31`) return { status: "not_ready" };
  const weeks = await getWeeks(uid, year);
  const lastWeek = weeks[weeks.length - 1];
  if (lastWeek?.isOfficialWeek && !lastWeek.finalizedAt) return { status: "not_ready" };

  const [workouts, recordHistories] = await Promise.all([getWorkouts(uid, year, homeTimezone), getRecordHistories(uid)]);
  const recap = buildYearRecap({ year, homeTimezone, workouts, weeks, recordHistories });
  return recap ? { status: "ready", recap } : { status: "none" };
}

/** A week belongs to the year it starts in. */
async function getWeeks(uid: string, year: number): Promise<UserWeekAggregate[]> {
  const snapshot = await db.collection("userWeekAggregates")
    .where("uid", "==", uid)
    .where("weekId", ">=", `${year}-01-01`)
    .where("weekId", "<=", `${year}-12-31`)
    .orderBy("weekId")
    .get();
  return snapshot.docs.map((doc) => doc.data() as UserWeekAggregate);
}

/** A workout belongs to the year of its local date, so look a day past each end and then filter. */
async function getWorkouts(uid: string, year: number, homeTimezone: string) {
  const snapshot = await db.collection("workouts")
    .where("uid", "==", uid)
    .where("completedAt", ">=", Timestamp.fromMillis(Date.UTC(year, 0, 1) - DAY_MS))
    .where("completedAt", "<", Timestamp.fromMillis(Date.UTC(year + 1, 0, 1) + DAY_MS))
    .orderBy("completedAt", "desc")
    .get();
  return snapshot.docs
    .map((doc) => doc.data() as Workout)
    .filter((workout) => workout.status !== "voided")
    .map(({ localDateKey, completedAt, duration, exercises }) => ({
      localDateKey: localDateKey ?? handleGetLocalDateKey(completedAt.toDate(), homeTimezone),
      duration,
      exercises: exercises.map((exercise) => normalizeExerciseUnits(exercise)),
    }))
    .filter((workout) => workout.localDateKey.startsWith(`${year}-`))
    .reverse();
}

async function getRecordHistories(uid: string): Promise<ExerciseRecordHistory[]> {
  const stats = await db.collection(`users/${uid}/exerciseStats`).get();
  // An exercise has a latest record only once a PR has been beaten.
  const improved = stats.docs.filter((doc) => (doc.data() as ExerciseStats).latestRecord);
  return Promise.all(improved.map(async (doc) => {
    const history = await doc.ref.collection("recordHistory").get();
    return { name: doc.get("name"), entries: history.docs.map((entry) => entry.data() as ExerciseRecordHistoryEntry) };
  }));
}
