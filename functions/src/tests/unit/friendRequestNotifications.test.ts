/// <reference types="jest" />
import { getFriendRequest, getUserFriend } from "../../firestore/social.js";
import { getUserByUid } from "../../firestore/user.js";
import { handleRespondToFriendRequest, handleSendFriendRequest } from "../../functions/social.js";
import { db } from "../../lib/firebaseAdmin.js";
import { sendPushNotificationToUser } from "../../services/notificationService.js";

jest.mock("../../lib/firebaseAdmin.js", () => ({ db: { runTransaction: jest.fn() } }));
jest.mock("../../firestore/social.js");
jest.mock("../../firestore/user.js");
jest.mock("../../functions/blocking.js", () => ({ isBlockedBetween: jest.fn().mockResolvedValue(false) }));
jest.mock("../../services/accountDeletionGuard.js", () => ({ isAccountDeleting: jest.fn().mockResolvedValue(false) }));
jest.mock("../../services/notificationService.js", () => ({ sendPushNotificationToUser: jest.fn() }));

const pendingRequest = { fromUid: "alice", toUid: "bob", toDisplayName: "Bob", status: "pending" };

beforeEach(() => {
  jest.mocked(db.runTransaction).mockImplementation(async (callback) => callback({} as any));
  jest.mocked(getUserByUid).mockResolvedValue({ exists: true, data: () => ({ displayName: "Alice" }) } as any);
});

test("a new request tells the app who sent it", async () => {
  jest.mocked(getFriendRequest).mockResolvedValue(null as any);
  jest.mocked(getUserFriend).mockResolvedValue(null as any);
  await handleSendFriendRequest("alice", "bob");
  expect(sendPushNotificationToUser).toHaveBeenCalledWith(expect.objectContaining({
    recipientUid: "bob", type: "friend_request", data: expect.objectContaining({ fromUid: "alice" }),
  }));
});

test("an accepted request has its own type, and still opens the friends list on older apps", async () => {
  jest.mocked(getFriendRequest).mockResolvedValue(pendingRequest as any);
  await handleRespondToFriendRequest("bob", "alice_bob", "accepted");
  expect(sendPushNotificationToUser).toHaveBeenCalledWith(expect.objectContaining({
    recipientUid: "alice", type: "accepted_friend_request", data: expect.objectContaining({ screen: "friendsList" }),
  }));
});

test("a declined request does not notify the sender", async () => {
  jest.mocked(getFriendRequest).mockResolvedValue(pendingRequest as any);
  await handleRespondToFriendRequest("bob", "alice_bob", "declined");
  expect(sendPushNotificationToUser).not.toHaveBeenCalled();
});
