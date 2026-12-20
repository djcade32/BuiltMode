/// <reference types="jest" />
import type { CrewMilestone, CrewRecapDoc } from "@builtmode/shared/types/crew";
import { Timestamp } from "firebase-admin/firestore";
import { handleGetCrewDetails, handleGetCrewProgress } from "../../functions/crew.js";
import { db } from "../../lib/firebaseAdmin.js";
import { processDueCrewRecaps } from "../../scheduled/processCrewRecaps.js";
import { buildCrewRecap, getNextCrewStreak, getRecapNotificationBody, getRecapSendAfter } from "../../services/crewRecap.js";
import { sendPushNotificationToUser } from "../../services/notificationService.js";
import { buildRecapsForClosedWeek } from "../../triggers/buildCrewRecaps.js";
import { clearFirestore } from "../utils/clearEmulators.js";

jest.mock("../../services/notificationService.js", () => ({
  sendPushNotificationToUser: jest.fn(),
  sendInboxNotification: jest.fn(),
}));
if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.GCLOUD_PROJECT?.startsWith("demo-")) throw new Error("Emulator required");

const at = (iso: string) => Timestamp.fromDate(new Date(iso));
const send = jest.mocked(sendPushNotificationToUser);
const CREW = "iron-crew";
const WEEK = "2026-12-07";
// Dante, Norman and Andre's weeks close at Monday 4 AM in their own home timezones.
const PEOPLE = {
  dante: { homeTimezone: "Europe/London", weekEndAt: at("2026-12-14T04:00:00Z") },
  norman: { homeTimezone: "America/New_York", weekEndAt: at("2026-12-14T09:00:00Z") },
  andre: { homeTimezone: "America/Los_Angeles", weekEndAt: at("2026-12-14T12:00:00Z") },
};
type Person = keyof typeof PEOPLE;
const JOINED = at("2026-11-01T00:00:00Z");

async function addPerson(uid: Person, displayName: string) {
  await db.doc(`users/${uid}`).set({ uid, homeTimezone: PEOPLE[uid].homeTimezone });
  await db.doc(`publicProfiles/${uid}`).set({ uid, displayName, username: uid, avatarUrl: null });
}

/** A member's week, still open until `finalizedAt` is set. */
async function setWeek(uid: Person, week: Record<string, unknown> = {}, weekId = WEEK) {
  await db.doc(`userWeekAggregates/${uid}_${weekId}`).set({
    uid, weekId, isOfficialWeek: true, weeklyTargetDays: 4, activeDaysThisWeek: 4, metTargetThisWeek: true,
    isDeloadWeek: false, streakWeeks: 3, weekEndAt: PEOPLE[uid].weekEndAt, finalizedAt: null, ...week,
  });
}
const closeWeek = (uid: Person, weekId = WEEK) =>
  db.doc(`userWeekAggregates/${uid}_${weekId}`).update({ finalizedAt: PEOPLE[uid].weekEndAt });

const getRecap = async (weekId = WEEK) => (await db.doc(`crews/${CREW}/recaps/${weekId}`).get()).data() as CrewRecapDoc | undefined;
const deliveries = async () => Object.fromEntries((await db.collection("crewRecapDeliveries").get()).docs
  .map((doc) => [doc.get("uid"), doc.get("sendAfter").toDate().toISOString()]));

beforeEach(async () => {
  await clearFirestore();
  send.mockReset().mockResolvedValue({ status: "sent", completedTokens: [], retryable: false, successCount: 1, failureCount: 0 });
  await addPerson("norman", "Norman Cade");
  await addPerson("dante", "Dante");
  await addPerson("andre", "Andre");
  await db.doc(`crews/${CREW}`).set({
    crewId: CREW, name: "The Iron Crew", description: null, ownerUid: "norman",
    memberUids: ["norman", "dante", "andre"], memberCount: 3,
    members: {
      norman: { role: "owner", joinedAt: JOINED },
      dante: { role: "member", joinedAt: JOINED },
      andre: { role: "member", joinedAt: JOINED },
    },
  });
  for (const uid of Object.keys(PEOPLE) as Person[]) await setWeek(uid);
});

afterAll(async () => {
  await clearFirestore();
  await db.terminate();
});

describe("getRecapSendAfter", () => {
  test.each([
    ["sends now during the day", "Europe/London", "2026-12-14T13:00:00Z", "2026-12-14T13:00:00.000Z"],
    ["waits for 9 AM in the morning", "America/Los_Angeles", "2026-12-14T13:00:00Z", "2026-12-14T17:00:00.000Z"],
    ["waits for the next morning at night", "America/New_York", "2026-12-15T03:00:00Z", "2026-12-15T14:00:00.000Z"],
    ["handles a 45-minute offset", "Asia/Kathmandu", "2026-12-14T00:00:00Z", "2026-12-14T03:15:00.000Z"],
  ])("%s", (_, homeTimezone, now, expected) => {
    expect(getRecapSendAfter(new Date(now), homeTimezone).toISOString()).toBe(expected);
  });
});

test("waits for the last member's week, then notifies everyone at 9 AM or later in their home timezone", async () => {
  await closeWeek("dante");
  await buildRecapsForClosedWeek("dante", WEEK, at("2026-12-14T05:00:00Z"));
  await closeWeek("norman");
  await buildRecapsForClosedWeek("norman", WEEK, at("2026-12-14T10:00:00Z"));
  expect(await getRecap()).toBeUndefined();
  // The first wait set a deadline 30 hours later.
  expect((await db.doc(`crewRecapJobs/${CREW}_${WEEK}`).get()).get("deadlineAt")).toEqual(at("2026-12-15T11:00:00Z"));

  await closeWeek("andre");
  await buildRecapsForClosedWeek("andre", WEEK, at("2026-12-14T13:00:00Z"));
  expect((await getRecap())?.members.map((member) => member.uid)).toEqual(["norman", "dante", "andre"]);
  expect((await db.doc(`crewRecapJobs/${CREW}_${WEEK}`).get()).exists).toBe(false);
  expect(await deliveries()).toEqual({
    dante: "2026-12-14T13:00:00.000Z", // 1 PM in London
    norman: "2026-12-14T14:00:00.000Z", // 8 AM in New York, so 9 AM
    andre: "2026-12-14T17:00:00.000Z", // 5 AM in Los Angeles, so 9 AM
  });

  // A second build never replaces the first.
  expect(await buildCrewRecap(CREW, WEEK, at("2026-12-14T14:00:00Z"))).toBe("already_built");
});

test("records deload, practice and late joiners the same way as the crew's weekly card", async () => {
  await setWeek("dante", { isDeloadWeek: true, metTargetThisWeek: false, finalizedAt: at("2026-12-14T05:00:00Z") });
  await db.doc(`userWeekAggregates/andre_${WEEK}`).delete(); // No official week yet.
  await db.doc(`crews/${CREW}`).update({ "members.newcomer": { role: "member", joinedAt: at("2026-12-15T00:00:00Z") },
    memberUids: ["norman", "dante", "andre", "newcomer"] });
  await closeWeek("norman");

  expect(await buildCrewRecap(CREW, WEEK, at("2026-12-14T13:00:00Z"))).toBe("built");
  const members = (await getRecap())?.members;
  expect(members?.map((member) => member.uid)).toEqual(["norman", "dante", "andre"]);
  expect(members?.find((member) => member.uid === "dante")).toMatchObject({ isDeloadWeek: true });
  expect(members?.find((member) => member.uid === "andre")).toMatchObject({ isPracticeWeek: true });
  // Only Norman was counted, and a recap with one counted member still notifies the crew.
  expect(Object.keys(await deliveries()).sort()).toEqual(["andre", "dante", "norman"]);
});

test("builds without waiting once the deadline passes", async () => {
  await closeWeek("dante");
  await closeWeek("norman");
  await buildRecapsForClosedWeek("norman", WEEK, at("2026-12-14T10:00:00Z"));

  await processDueCrewRecaps(at("2026-12-15T15:45:00Z"));
  expect(await getRecap()).toBeUndefined();
  await processDueCrewRecaps(at("2026-12-15T16:00:00Z"));
  expect((await getRecap())?.members).toHaveLength(3);
});

test("sends each notification once, when due, and skips people who left or turned it off", async () => {
  for (const uid of Object.keys(PEOPLE) as Person[]) await closeWeek(uid);
  await setWeek("andre", { metTargetThisWeek: false, activeDaysThisWeek: 2, finalizedAt: PEOPLE.andre.weekEndAt });
  await buildCrewRecap(CREW, WEEK, at("2026-12-14T13:00:00Z"));
  await db.doc("users/norman").update({ crewRecapEnabled: false });

  await processDueCrewRecaps(at("2026-12-14T13:00:00Z"));
  expect(send).toHaveBeenCalledTimes(1);
  expect(send).toHaveBeenCalledWith(expect.objectContaining({
    recipientUid: "dante", title: "The Iron Crew", body: "Last week, 2 of 3 members met their target.",
    type: "crew_weekly_recap", data: { crewId: CREW, weekId: WEEK },
  }));

  // Andre leaves before his 9 AM notification.
  await db.doc(`crews/${CREW}`).update({ memberUids: ["norman", "dante"] });
  await processDueCrewRecaps(at("2026-12-14T18:00:00Z"));
  await processDueCrewRecaps(at("2026-12-14T19:00:00Z"));
  expect(send).toHaveBeenCalledTimes(1);
  expect(await deliveries()).toEqual({});
});

test("crew details show last week's recap with names, current members only, and the week before", async () => {
  for (const uid of Object.keys(PEOPLE) as Person[]) await closeWeek(uid);
  const previousWeek = "2026-11-30";
  await db.doc(`crews/${CREW}/recaps/${previousWeek}`).set({
    crewId: CREW, weekId: previousWeek, builtAt: Timestamp.now(),
    members: ["norman", "dante", "andre"].map((uid) => ({
      uid, weeklyTargetDays: 4, activeDays: 1, metTarget: uid === "norman", isDeloadWeek: false, isPracticeWeek: false, streakWeeks: 0,
    })),
  });
  await buildCrewRecap(CREW, WEEK, Timestamp.now());
  // Andre has since left, so he isn't shown or counted.
  await db.doc(`crews/${CREW}`).update({ memberUids: ["norman", "dante"] });

  const { lastWeekRecap } = await handleGetCrewDetails("dante", { crewId: CREW });
  expect(lastWeekRecap).toMatchObject({
    weekId: WEEK,
    summary: { membersCounted: 2, membersMetTarget: 2 },
    previousSummary: { membersCounted: 2, membersMetTarget: 1 },
  });
  expect(lastWeekRecap?.members.map((member) => member.displayName)).toEqual(["Norman Cade", "Dante"]);
});

test("the recap counts who finished that week's crew workout, leaving out anyone who left", async () => {
  for (const uid of Object.keys(PEOPLE) as Person[]) await closeWeek(uid);
  await buildCrewRecap(CREW, WEEK, Timestamp.now());
  const getShown = async () => (await handleGetCrewDetails("norman", { crewId: CREW })).lastWeekRecap?.crewWorkout;
  expect(await getShown()).toBeNull();

  const finished = (uid: Person) => ({ uid, sessionId: uid, completedAtMs: 1 });
  await db.doc(`crews/${CREW}/workouts/${WEEK}`).set({
    name: "Leg Day", exercises: [], completions: { dante: finished("dante"), andre: finished("andre") },
  });
  expect(await getShown()).toEqual({ name: "Leg Day", finishedCount: 2 });

  await db.doc(`crews/${CREW}`).update({ memberUids: ["norman", "dante"] });
  expect(await getShown()).toEqual({ name: "Leg Day", finishedCount: 1 });
});

test("crew details hide a recap more than 7 days old", async () => {
  for (const uid of Object.keys(PEOPLE) as Person[]) await closeWeek(uid);
  await buildCrewRecap(CREW, WEEK, Timestamp.fromMillis(Date.now() - 8 * 24 * 60 * 60 * 1000));
  expect((await handleGetCrewDetails("dante", { crewId: CREW })).lastWeekRecap).toBeNull();
});

test.each([
  [{ membersCounted: 6, membersMetTarget: 4 }, "Last week, 4 of 6 members met their target."],
  [{ membersCounted: 3, membersMetTarget: 3 }, "Last week, all 3 members met their target."],
  [{ membersCounted: 1, membersMetTarget: 0 }, "Last week, 0 of 1 member met their target."],
])("notification text for %o", (summary, body) => {
  expect(getRecapNotificationBody(summary)).toBe(body);
});

test("notification text includes milestones earned that week", () => {
  const summary = { membersCounted: 3, membersMetTarget: 3 };
  const streak: CrewMilestone = { type: "crew_streak", threshold: 4, weekId: WEEK, earnedAtMs: 1 };
  const targets: CrewMilestone = { ...streak, type: "targets_met", threshold: 25 };
  expect(getRecapNotificationBody(summary, [streak]))
    .toBe("Last week, all 3 members met their target. Milestone earned: 4-Week Crew Streak.");
  expect(getRecapNotificationBody(summary, [streak, targets]))
    .toBe("Last week, all 3 members met their target. Milestones earned: 4-Week Crew Streak, 25 Targets Met.");
});

describe("crew streak", () => {
  const summary = (membersCounted: number, membersMetTarget: number) => ({ membersCounted, membersMetTarget });
  const streak = (currentWeeks: number, bestWeeks: number, lastWeekId: string) => ({ currentWeeks, bestWeeks, lastWeekId });

  test("adds a week when every counted member met their target, and ends when anyone missed", () => {
    expect(getNextCrewStreak(undefined, "2026-12-07", summary(3, 3))).toEqual(streak(1, 1, "2026-12-07"));
    expect(getNextCrewStreak(streak(5, 5, "2026-11-30"), "2026-12-07", summary(3, 3))).toEqual(streak(6, 6, "2026-12-07"));
    expect(getNextCrewStreak(streak(6, 8, "2026-11-30"), "2026-12-07", summary(3, 2))).toEqual(streak(0, 8, "2026-12-07"));
  });

  test("pauses when fewer than two members were counted, and starts over after a skipped week", () => {
    for (const paused of [summary(0, 0), summary(1, 1), summary(1, 0)]) {
      expect(getNextCrewStreak(streak(4, 4, "2026-11-30"), "2026-12-07", paused)).toEqual(streak(4, 4, "2026-12-07"));
    }
    // No recap for 2026-11-30, so the streak from 2026-11-23 doesn't carry on.
    expect(getNextCrewStreak(streak(4, 4, "2026-11-23"), "2026-12-07", summary(3, 3))).toEqual(streak(1, 4, "2026-12-07"));
  });

  test("never applies the same or an older week twice", () => {
    const current = streak(4, 4, "2026-12-07");
    expect(getNextCrewStreak(current, "2026-12-07", summary(3, 3))).toBe(current);
    expect(getNextCrewStreak(current, "2026-11-30", summary(3, 0))).toBe(current);
  });

  test("is saved with the recap and shown on Crew Details", async () => {
    await db.doc(`crews/${CREW}`).update({
      streak: streak(5, 7, "2026-11-30"), milestones: { fullWeeks: 7, targetsMet: 21, earned: [] },
    });
    for (const uid of Object.keys(PEOPLE) as Person[]) await closeWeek(uid);
    await buildCrewRecap(CREW, WEEK, at("2026-12-14T13:00:00Z"));
    expect((await db.doc(`crews/${CREW}`).get()).get("streak")).toEqual(streak(6, 7, WEEK));

    const details = await handleGetCrewDetails("norman", { crewId: CREW });
    expect(details.summary).toMatchObject({ streakWeeks: 6, bestStreakWeeks: 7 });
  });
});

describe("crew milestones", () => {
  /** Saves a past recap the way it was before milestones existed. */
  const savePastRecap = (weekId: string, builtAt: Timestamp) => db.doc(`crews/${CREW}/recaps/${weekId}`).set({
    crewId: CREW, weekId, builtAt, members: ["norman", "dante", "andre"].map((uid) => ({
      uid, weeklyTargetDays: 4, activeDays: 4, metTarget: true, isDeloadWeek: false, isPracticeWeek: false, streakWeeks: 1,
    })),
  });

  test("are saved once with the recap and mentioned in its notification", async () => {
    await db.doc(`crews/${CREW}`).update({ milestones: { fullWeeks: 9, targetsMet: 30, earned: [] } });
    for (const uid of Object.keys(PEOPLE) as Person[]) await closeWeek(uid);
    const now = at("2026-12-14T13:00:00Z");
    await buildCrewRecap(CREW, WEEK, now);
    await buildCrewRecap(CREW, WEEK, now);

    const { milestones } = await handleGetCrewDetails("norman", { crewId: CREW });
    expect(milestones).toEqual({
      fullWeeks: 10, targetsMet: 33,
      earned: [{ type: "full_weeks", threshold: 10, weekId: WEEK, earnedAtMs: now.toMillis() }],
    });
    const posts = await db.collection("feedItems").get();
    expect(posts.docs.map((post) => post.data())).toEqual([expect.objectContaining({
      type: "crew_milestone", crewMilestoneType: "full_weeks", actorUid: CREW, actorDisplayName: "The Iron Crew",
      milestone: { id: `full_weeks_10_${WEEK}`, threshold: 10, achievedAt: now.toMillis() },
    })]);
    await processDueCrewRecaps(now);
    expect(send).toHaveBeenCalledWith(expect.objectContaining({
      recipientUid: "dante", body: "Last week, all 3 members met their target. Milestone earned: 10 Full Weeks.",
    }));
  });

  test("catch up on past recaps for a crew that has none saved, without announcing or posting old ones", async () => {
    const pastWeeks = ["2026-11-02", "2026-11-09", "2026-11-16", "2026-11-23", "2026-11-30"];
    for (const weekId of pastWeeks) await savePastRecap(weekId, at(`${weekId}T12:00:00Z`));
    const streakEarned = { type: "crew_streak", threshold: 4, weekId: "2026-11-23", earnedAtMs: at("2026-11-23T12:00:00Z").toMillis() };

    // Crew Details shows them right away, before the next recap saves them.
    const before = await handleGetCrewDetails("norman", { crewId: CREW });
    expect(before.milestones).toEqual({ fullWeeks: 5, targetsMet: 15, earned: [streakEarned] });
    expect(before.summary.streakWeeks).toBe(5);

    for (const uid of Object.keys(PEOPLE) as Person[]) await closeWeek(uid);
    await buildCrewRecap(CREW, WEEK, at("2026-12-14T13:00:00Z"));
    const crew = (await db.doc(`crews/${CREW}`).get()).data();
    expect(crew?.milestones).toEqual({ fullWeeks: 6, targetsMet: 18, earned: [streakEarned] });
    expect(crew?.streak).toEqual({ currentWeeks: 6, bestWeeks: 6, lastWeekId: WEEK });
    expect((await db.collection("feedItems").get()).size).toBe(0);

    await processDueCrewRecaps(at("2026-12-14T13:00:00Z"));
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ body: "Last week, all 3 members met their target." }));
  });

  test("start at zero for a crew with no finished weeks", async () => {
    expect((await handleGetCrewDetails("norman", { crewId: CREW })).milestones).toEqual({ fullWeeks: 0, targetsMet: 0, earned: [] });
  });
});

test("crew progress lists finished weeks, keeps former members in the totals, and is for members only", async () => {
  const memberWeek = (uid: string, overrides = {}) => ({
    uid, weeklyTargetDays: 4, activeDays: 4, metTarget: true, isDeloadWeek: false, isPracticeWeek: false, streakWeeks: 1, ...overrides,
  });
  const saveRecap = (weekId: string, members: object[]) =>
    db.doc(`crews/${CREW}/recaps/${weekId}`).set({ crewId: CREW, weekId, members, builtAt: Timestamp.now() });
  await saveRecap("2026-12-07", [memberWeek("norman", { isDeloadWeek: true }), memberWeek("andre", { metTarget: false })]);
  await saveRecap("2026-11-30", [memberWeek("norman"), memberWeek("former", { metTarget: false }), memberWeek("dante", { isPracticeWeek: true })]);

  const progress = await handleGetCrewProgress("dante", { crewId: CREW });
  expect(progress.members.map((member) => member.displayName)).toEqual(["Norman Cade", "Andre", "Dante"]);
  expect(progress.weeks).toEqual([
    { weekId: "2026-11-30", summary: { membersCounted: 2, membersMetTarget: 1 }, statuses: { norman: "met", dante: "practice" } },
    { weekId: "2026-12-07", summary: { membersCounted: 1, membersMetTarget: 0 }, statuses: { norman: "deload", andre: "missed" } },
  ]);
  await expect(handleGetCrewProgress("stranger", { crewId: CREW })).rejects.toMatchObject({ code: "not-found" });
});
