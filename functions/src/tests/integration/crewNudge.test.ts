/// <reference types="jest" />
import { Timestamp } from "firebase-admin/firestore";
import { getNudgeBody, handleGetCrewDetails, handleNudgeCrewMember } from "../../functions/crew.js";
import { db } from "../../lib/firebaseAdmin.js";
import { sendPushNotificationToUser } from "../../services/notificationService.js";
import { handleGetWeekId } from "../../utils/weekId.js";
import { clearFirestore } from "../utils/clearEmulators.js";

jest.mock("../../services/notificationService.js", () => ({
  sendPushNotificationToUser: jest.fn(),
  sendInboxNotification: jest.fn(),
}));
if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.GCLOUD_PROJECT?.startsWith("demo-")) throw new Error("Emulator required");

const send = jest.mocked(sendPushNotificationToUser);
const CREW = "iron-crew";
const TIMEZONE = "America/New_York";
const weekId = () => handleGetWeekId(new Date(), TIMEZONE);
const JOINED = Timestamp.fromDate(new Date("2026-01-01T00:00:00Z"));

async function addMember(uid: string, displayName: string, week: Record<string, unknown> | null) {
  await db.doc(`users/${uid}`).set({ uid, homeTimezone: TIMEZONE, weeklyTargetDays: 5 });
  await db.doc(`publicProfiles/${uid}`).set({ uid, displayName, username: uid, avatarUrl: null });
  if (week) {
    await db.doc(`userWeekAggregates/${uid}_${weekId()}`).set({
      uid, weekId: weekId(), isOfficialWeek: true, isDeloadWeek: false, weeklyTargetDays: 5,
      activeDaysThisWeek: 4, metTargetThisWeek: false, finalizedAt: null, ...week,
    });
  }
}

const nudge = (from: string, to: string, crewId = CREW) => handleNudgeCrewMember(from, { crewId, memberUid: to });
const memberRow = async (viewer: string, uid: string) =>
  (await handleGetCrewDetails(viewer, { crewId: CREW })).members.find((member) => member.uid === uid);

beforeEach(async () => {
  await clearFirestore();
  send.mockReset().mockResolvedValue({ status: "sent", completedTokens: [], retryable: false, successCount: 1, failureCount: 0 });
  await addMember("norman", "Norman Cade", {});
  await addMember("james", "James Wilson", {});
  await addMember("dante", "Dante", { isDeloadWeek: true });
  await addMember("andre", "Andre", { metTargetThisWeek: true, activeDaysThisWeek: 5 });
  await addMember("newbie", "Newbie", null);
  const uids = ["norman", "james", "dante", "andre", "newbie"];
  await db.doc(`crews/${CREW}`).set({
    crewId: CREW, name: "The Iron Crew", description: null, ownerUid: "norman", memberUids: uids, memberCount: uids.length,
    members: Object.fromEntries(uids.map((uid) => [uid, { role: uid === "norman" ? "owner" : "member", joinedAt: JOINED }])),
  });
});

afterAll(async () => {
  await clearFirestore();
  await db.terminate();
});

test("sends the nudge with the crew's wording and records it for the member's week", async () => {
  await nudge("norman", "james");
  expect(send).toHaveBeenCalledWith(expect.objectContaining({
    recipientUid: "james",
    title: "Your crew is checking in.",
    body: "Norman sent you a nudge. You're one training day away from meeting your weekly target.",
    type: "crew_nudge",
    data: { crewId: CREW, fromUid: "norman", targetUid: "james" },
  }));
  expect((await db.doc(`crewNudges/norman_james_${weekId()}`).get()).exists).toBe(true);
});

test("allows one nudge per person per member per week, even from another shared crew", async () => {
  await db.doc("crews/second").set({ ...(await db.doc(`crews/${CREW}`).get()).data(), crewId: "second" });
  await nudge("norman", "james");
  await expect(nudge("norman", "james")).rejects.toMatchObject({ code: "already-exists" });
  await expect(nudge("norman", "james", "second")).rejects.toMatchObject({ code: "already-exists" });
  // Someone else can still nudge James.
  await nudge("andre", "james");
  expect(send).toHaveBeenCalledTimes(2);
});

test.each([
  ["on a deload week", "dante"],
  ["who already met their target", "andre"],
  ["in a practice week", "newbie"],
])("refuses to nudge a member %s", async (_, uid) => {
  await expect(nudge("norman", uid)).rejects.toMatchObject({ code: "failed-precondition" });
  expect(send).not.toHaveBeenCalled();
});

test("refuses yourself, non-members and people outside the crew", async () => {
  await expect(nudge("norman", "norman")).rejects.toMatchObject({ code: "invalid-argument" });
  await expect(nudge("stranger", "james")).rejects.toMatchObject({ code: "not-found" });
  await expect(nudge("norman", "stranger")).rejects.toMatchObject({ code: "failed-precondition" });
});

test("crew details tell each viewer who they can nudge and who they already nudged", async () => {
  expect(await memberRow("norman", "james")).toMatchObject({ canNudge: true, nudgedByMe: false });
  expect(await memberRow("norman", "norman")).toMatchObject({ canNudge: false, nudgedByMe: false });
  expect(await memberRow("norman", "dante")).toMatchObject({ canNudge: false });
  expect(await memberRow("norman", "andre")).toMatchObject({ canNudge: false });

  await nudge("norman", "james");
  expect(await memberRow("norman", "james")).toMatchObject({ canNudge: false, nudgedByMe: true });
  // Andre hasn't nudged James, so he still can.
  expect(await memberRow("andre", "james")).toMatchObject({ canNudge: true, nudgedByMe: false });
});

test.each([
  [1, "Norman sent you a nudge. You're one training day away from meeting your weekly target."],
  [3, "Norman sent you a nudge. You're three training days away from meeting your weekly target."],
  [9, "Norman sent you a nudge. You're 9 training days away from meeting your weekly target."],
])("nudge text for %i days left", (days, body) => {
  expect(getNudgeBody("Norman", days)).toBe(body);
});
