// functions/src/tests/integration/crew.test.ts

import type { Crew, CrewInvite } from "@builtmode/shared/types/crew";
import type { CreateUserProfileRequest } from "@builtmode/shared/types/user";
import { Timestamp } from "firebase-admin/firestore";
import { handleBlockUser } from "../../functions/blocking.js";
import {
  handleCancelCrewInvite,
  handleCreateCrew,
  handleDeleteCrew,
  handleGetCrewDetails,
  handleGetCrewInviteOptions,
  handleGetSharedCrews,
  handleInviteToCrew,
  handleLeaveCrew,
  handleRemoveCrewMember,
  handleRespondToCrewInvite,
  handleTransferCrewOwnership,
  handleUpdateCrew,
} from "../../functions/crew.js";
import { handleReportCrew } from "../../functions/reportPost.js";
import { handleRemoveFriend } from "../../functions/social.js";
import { handleCreateUserProfile } from "../../functions/user.js";
import { db } from "../../lib/firebaseAdmin.js";
import { removeUserFromAllCrews } from "../../services/crewMembership.js";
import { expireDueCrewInvites } from "../../scheduled/expireCrewInvites.js";
import { handleGetWeekId } from "../../utils/weekId.js";
import { clearAuth, clearFirestore } from "../utils/clearEmulators.js";

const DAY_MS = 24 * 60 * 60 * 1000;

const profile = (name: string, unique: string): CreateUserProfileRequest => ({
  username: `${name.toLowerCase()}${unique}`,
  displayName: name,
  goal: "BUILD MUSCLE",
  metrics: { height: 70, weight: 180, bodyFatPercentage: 15, system: "IMPERIAL" },
  homeTimezone: "America/New_York",
  weeklyTargetDays: 4,
});

async function makeFriends(a: string, b: string) {
  const now = Timestamp.now();
  await db.doc(`users/${a}/friends/${b}`).set({ uid: b, createdAt: now, updatedAt: now });
  await db.doc(`users/${b}/friends/${a}`).set({ uid: a, createdAt: now, updatedAt: now });
}

const getCrew = async (crewId: string) => (await db.doc(`crews/${crewId}`).get()).data() as Crew | undefined;
const getInvite = async (crewId: string, uid: string) =>
  (await db.doc(`crewInvites/${crewId}_${uid}`).get()).data() as CrewInvite | undefined;

describe("crew functions", () => {
  // Norman owns the crew. Dante and Marcus are friends with everyone; James is friends only with Norman.
  let norman: string;
  let dante: string;
  let marcus: string;
  let james: string;

  beforeEach(async () => {
    await clearFirestore();
    await clearAuth();
    const unique = Date.now().toString();
    norman = `norman-${unique}`;
    dante = `dante-${unique}`;
    marcus = `marcus-${unique}`;
    james = `james-${unique}`;
    await handleCreateUserProfile(norman, profile("Norman", unique));
    await handleCreateUserProfile(dante, profile("Dante", unique));
    await handleCreateUserProfile(marcus, profile("Marcus", unique));
    await handleCreateUserProfile(james, profile("James", unique));
    await makeFriends(norman, dante);
    await makeFriends(norman, marcus);
    await makeFriends(dante, marcus);
    await makeFriends(norman, james);
  });

  /** Norman creates The Iron Crew and both Dante and Marcus join. */
  async function createFullCrew(): Promise<string> {
    const { crewId } = await handleCreateCrew(norman, { name: "The Iron Crew", inviteeUids: [dante, marcus] });
    await handleRespondToCrewInvite(dante, { crewId, accept: true });
    await handleRespondToCrewInvite(marcus, { crewId, accept: true });
    return crewId;
  }

  describe("creating and inviting", () => {
    it("creates a crew owned by the caller with pending invitations", async () => {
      const { crewId } = await handleCreateCrew(norman, {
        name: "  The Iron Crew ", description: "", inviteeUids: [dante, marcus],
      });

      const crew = await getCrew(crewId);
      expect(crew).toMatchObject({
        name: "The Iron Crew", description: null, ownerUid: norman, memberUids: [norman], memberCount: 1,
      });
      expect(crew?.members[norman].role).toBe("owner");
      expect((await getInvite(crewId, dante))?.status).toBe("pending");
      expect((await getInvite(crewId, marcus))?.status).toBe("pending");
    });

    it("rejects an invitee who isn't a friend", async () => {
      await db.doc(`users/${norman}/friends/${james}`).delete();
      await db.doc(`users/${james}/friends/${norman}`).delete();
      await expect(handleCreateCrew(norman, { name: "Crew", inviteeUids: [james] }))
        .rejects.toMatchObject({ code: "failed-precondition" });
    });

    it("only lets someone friends with every member be invited", async () => {
      const crewId = await createFullCrew();
      // James isn't friends with Dante or Marcus.
      await expect(handleInviteToCrew(norman, { crewId, inviteeUids: [james] }))
        .rejects.toMatchObject({ code: "failed-precondition" });
    });

    it("only lets the owner invite", async () => {
      const crewId = await createFullCrew();
      await makeFriends(dante, james);
      await makeFriends(marcus, james);
      await expect(handleInviteToCrew(dante, { crewId, inviteeUids: [james] }))
        .rejects.toMatchObject({ code: "permission-denied" });
    });

    it("counts pending invitations toward the 20-person limit", async () => {
      const crewId = await createFullCrew();
      await makeFriends(dante, james);
      await makeFriends(marcus, james);
      await db.doc(`crews/${crewId}`).update({ memberCount: 20 });
      await expect(handleInviteToCrew(norman, { crewId, inviteeUids: [james] }))
        .rejects.toMatchObject({ code: "resource-exhausted" });
    });

    it("waits 7 days before re-inviting someone who declined", async () => {
      const { crewId } = await handleCreateCrew(norman, { name: "Crew", inviteeUids: [james] });
      await handleRespondToCrewInvite(james, { crewId, accept: false });
      expect((await getInvite(crewId, james))?.status).toBe("declined");

      await expect(handleInviteToCrew(norman, { crewId, inviteeUids: [james] }))
        .rejects.toMatchObject({ code: "failed-precondition" });

      await db.doc(`crewInvites/${crewId}_${james}`).update({
        respondedAt: Timestamp.fromMillis(Date.now() - 8 * DAY_MS),
      });
      await handleInviteToCrew(norman, { crewId, inviteeUids: [james] });
      expect((await getInvite(crewId, james))?.status).toBe("pending");
    });

    it("lets the owner cancel an invitation", async () => {
      const { crewId } = await handleCreateCrew(norman, { name: "Crew", inviteeUids: [james] });
      await handleCancelCrewInvite(norman, { crewId, inviteeUid: james });
      expect((await getInvite(crewId, james))?.status).toBe("cancelled");
      await expect(handleRespondToCrewInvite(james, { crewId, accept: true }))
        .rejects.toMatchObject({ code: "not-found" });
    });

    it("enforces the 10-crew limit", async () => {
      for (let i = 0; i < 10; i++) {
        await db.collection("crews").add({ memberUids: [norman], memberCount: 1 });
      }
      await expect(handleCreateCrew(norman, { name: "One too many", inviteeUids: [dante] }))
        .rejects.toMatchObject({ code: "resource-exhausted" });
    });
  });

  describe("responding to invitations", () => {
    it("adds the member when they accept", async () => {
      const crewId = await createFullCrew();
      const crew = await getCrew(crewId);
      expect(crew?.memberUids).toEqual([norman, dante, marcus]);
      expect(crew?.memberCount).toBe(3);
      expect(crew?.members[dante].role).toBe("member");
      expect((await getInvite(crewId, dante))?.status).toBe("accepted");
    });

    it("checks friendships again when accepting and names who is missing", async () => {
      const { crewId } = await handleCreateCrew(norman, { name: "Crew", inviteeUids: [dante, marcus] });
      await handleRespondToCrewInvite(dante, { crewId, accept: true });
      // Marcus and Dante stop being friends after the invitation was sent.
      await db.doc(`users/${marcus}/friends/${dante}`).delete();
      await db.doc(`users/${dante}/friends/${marcus}`).delete();

      await expect(handleRespondToCrewInvite(marcus, { crewId, accept: true }))
        .rejects.toMatchObject({ code: "failed-precondition", details: { missingUids: [dante] } });
      // The invitation stays open so Marcus can join once the friendship exists again.
      expect((await getInvite(crewId, marcus))?.status).toBe("pending");
    });

    it("refuses an expired invitation and the daily job marks it expired", async () => {
      const { crewId } = await handleCreateCrew(norman, { name: "Crew", inviteeUids: [dante] });
      await db.doc(`crewInvites/${crewId}_${dante}`).update({ expiresAt: Timestamp.fromMillis(Date.now() - 1000) });

      await expect(handleRespondToCrewInvite(dante, { crewId, accept: true }))
        .rejects.toMatchObject({ code: "not-found" });
      expect(await expireDueCrewInvites(Timestamp.now())).toBe(1);
      expect((await getInvite(crewId, dante))?.status).toBe("expired");
    });
  });

  describe("membership changes", () => {
    it("makes an owner with other members choose who takes over", async () => {
      const crewId = await createFullCrew();
      await expect(handleLeaveCrew(norman, { crewId }))
        .rejects.toMatchObject({ code: "invalid-argument" });

      await handleLeaveCrew(norman, { crewId, newOwnerUid: marcus });
      const crew = await getCrew(crewId);
      expect(crew?.ownerUid).toBe(marcus);
      expect(crew?.members[marcus].role).toBe("owner");
      expect(crew?.memberUids).toEqual([dante, marcus]);
    });

    it("deletes the crew and cancels invitations when the last member leaves", async () => {
      const { crewId } = await handleCreateCrew(norman, { name: "Crew", inviteeUids: [dante] });
      await handleLeaveCrew(norman, { crewId });
      expect(await getCrew(crewId)).toBeUndefined();
      expect((await getInvite(crewId, dante))?.status).toBe("cancelled");
    });

    // The app's Firebase client sends a missing newOwnerUid as null.
    it("lets a member leave when the app sends newOwnerUid as null", async () => {
      const crewId = await createFullCrew();
      await handleLeaveCrew(dante, { crewId, newOwnerUid: null });
      expect((await getCrew(crewId))?.memberUids).toEqual([norman, marcus]);
    });

    it("lets the last member leave, and still asks an owner with members to choose, when newOwnerUid is null", async () => {
      const crewId = await createFullCrew();
      await expect(handleLeaveCrew(norman, { crewId, newOwnerUid: null }))
        .rejects.toMatchObject({ code: "invalid-argument" });

      const { crewId: soloCrewId } = await handleCreateCrew(norman, { name: "Solo", inviteeUids: [dante] });
      await handleLeaveCrew(norman, { crewId: soloCrewId, newOwnerUid: null });
      expect(await getCrew(soloCrewId)).toBeUndefined();
    });

    it("lets the owner remove a member but not themselves", async () => {
      const crewId = await createFullCrew();
      await handleRemoveCrewMember(norman, { crewId, memberUid: dante });
      expect((await getCrew(crewId))?.memberUids).toEqual([norman, marcus]);
      await expect(handleRemoveCrewMember(norman, { crewId, memberUid: norman }))
        .rejects.toMatchObject({ code: "invalid-argument" });
      await expect(handleRemoveCrewMember(marcus, { crewId, memberUid: norman }))
        .rejects.toMatchObject({ code: "permission-denied" });
    });

    it("transfers ownership to a chosen member", async () => {
      const crewId = await createFullCrew();
      await handleTransferCrewOwnership(norman, { crewId, newOwnerUid: dante });
      const crew = await getCrew(crewId);
      expect(crew?.ownerUid).toBe(dante);
      expect(crew?.members[dante].role).toBe("owner");
      expect(crew?.members[norman].role).toBe("member");
    });

    it("lets only the owner edit or delete the crew", async () => {
      const crewId = await createFullCrew();
      await expect(handleUpdateCrew(dante, { crewId, name: "Renamed" }))
        .rejects.toMatchObject({ code: "permission-denied" });
      await handleUpdateCrew(norman, { crewId, name: "Renamed", description: "Show up." });
      expect(await getCrew(crewId)).toMatchObject({ name: "Renamed", description: "Show up." });

      await expect(handleDeleteCrew(dante, { crewId })).rejects.toMatchObject({ code: "permission-denied" });
      await handleDeleteCrew(norman, { crewId });
      expect(await getCrew(crewId)).toBeUndefined();
    });
  });

  describe("ending a friendship", () => {
    it("removes whoever removes the friend from shared crews", async () => {
      const crewId = await createFullCrew();
      await handleRemoveFriend(dante, marcus);
      expect((await getCrew(crewId))?.memberUids).toEqual([norman, marcus]);
    });

    it("passes ownership to the longest-joined member when the owner ends a friendship", async () => {
      const crewId = await createFullCrew();
      await handleRemoveFriend(norman, marcus);
      const crew = await getCrew(crewId);
      expect(crew?.ownerUid).toBe(dante); // Dante joined before Marcus.
      expect(crew?.memberUids).toEqual([dante, marcus]);
    });

    it("removes whoever blocks from shared crews", async () => {
      const crewId = await createFullCrew();
      await handleBlockUser(marcus, { targetUid: dante });
      expect((await getCrew(crewId))?.memberUids).toEqual([norman, dante]);
    });

    it("leaves crews the two people don't share untouched", async () => {
      const crewId = await createFullCrew();
      await handleRemoveFriend(norman, james);
      expect((await getCrew(crewId))?.memberUids).toEqual([norman, dante, marcus]);
    });

    it("lists shared crews and the next owner for the confirmation", async () => {
      const crewId = await createFullCrew();
      expect(await handleGetSharedCrews(norman, { otherUid: marcus })).toEqual([
        { crewId, name: "The Iron Crew", isOwner: true, nextOwnerDisplayName: "Dante" },
      ]);
      expect(await handleGetSharedCrews(norman, { otherUid: james })).toEqual([]);
    });
  });

  describe("reads for the app", () => {
    it("returns details with the owner first and names only for the owner", async () => {
      const crewId = await createFullCrew();
      await makeFriends(dante, james);
      await makeFriends(marcus, james);
      await handleInviteToCrew(norman, { crewId, inviteeUids: [james] });

      const forOwner = await handleGetCrewDetails(norman, { crewId });
      expect(forOwner.members.map((member) => member.displayName)).toEqual(["Norman", "Dante", "Marcus"]);
      expect(forOwner.pendingInviteCount).toBe(1);
      expect(forOwner.pendingInvites?.map((invite) => invite.uid)).toEqual([james]);
      expect(forOwner.members[0].role).toBe("owner");

      const forMember = await handleGetCrewDetails(dante, { crewId });
      expect(forMember.pendingInviteCount).toBe(1);
      expect(forMember.pendingInvites).toBeNull();

      await expect(handleGetCrewDetails(james, { crewId })).rejects.toMatchObject({ code: "not-found" });
    });

    it("returns each member's Mode Score, and null for members still in their practice week", async () => {
      const crewId = await createFullCrew();
      await db.doc(`userStats/${norman}`).update({ modeScore: 78, currentWeekStreak: 6 });
      // Dante's first official week has started, with no workouts yet.
      const weekId = handleGetWeekId(new Date(), "America/New_York");
      await db.doc(`userWeekAggregates/${dante}_${weekId}`).set({ uid: dante, weekId, isOfficialWeek: true });

      const { members } = await handleGetCrewDetails(norman, { crewId });
      expect(members.map(({ displayName, modeScore, streakWeeks }) => [displayName, modeScore, streakWeeks])).toEqual([
        ["Norman", 78, 6], ["Dante", 0, 0], ["Marcus", null, 0],
      ]);
    });

    it("tells the app which friends aren't friends with each other", async () => {
      const options = await handleGetCrewInviteOptions(norman, {});
      expect(options.notFriendsWith[james].sort()).toEqual([dante, marcus].sort());
      expect(options.notFriendsWith[dante]).toEqual([james]);
      expect(options.unavailableUids).toEqual([]);

      const crewId = await createFullCrew();
      const forCrew = await handleGetCrewInviteOptions(norman, { crewId });
      expect(forCrew.alreadyInCrewUids.sort()).toEqual([dante, marcus].sort());
      await expect(handleGetCrewInviteOptions(dante, { crewId })).rejects.toMatchObject({ code: "permission-denied" });
    });

    it("lets members report a crew, but not the owner or outsiders", async () => {
      const crewId = await createFullCrew();
      expect(await handleReportCrew(dante, { crewId, reason: "spam" })).toMatchObject({ status: "submitted" });
      expect(await handleReportCrew(dante, { crewId, reason: "spam" })).toMatchObject({ status: "already_reported" });
      await expect(handleReportCrew(norman, { crewId, reason: "spam" })).rejects.toMatchObject({ code: "failed-precondition" });
      await expect(handleReportCrew(james, { crewId, reason: "spam" })).rejects.toMatchObject({ code: "not-found" });
    });
  });

  describe("account deletion", () => {
    it("removes the user from every crew and passes ownership on", async () => {
      const crewId = await createFullCrew();
      const { crewId: soloCrewId } = await handleCreateCrew(norman, { name: "Solo", inviteeUids: [james] });

      await removeUserFromAllCrews(norman);

      const crew = await getCrew(crewId);
      expect(crew?.ownerUid).toBe(dante);
      expect(crew?.memberUids).toEqual([dante, marcus]);
      expect(await getCrew(soloCrewId)).toBeUndefined();
      expect((await getInvite(soloCrewId, james))?.status).toBe("cancelled");
    });
  });
});
