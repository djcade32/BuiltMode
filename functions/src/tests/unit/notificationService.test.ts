/// <reference types="jest" />
import { sendPushNotificationToUser } from "../../services/notificationService.js";
import { getMessaging } from "firebase-admin/messaging";
import { getFirestore } from "firebase-admin/firestore";
jest.mock("firebase-admin/messaging", () => ({ getMessaging: jest.fn() }));
jest.mock("firebase-admin/firestore", () => {
  const db = { collection: jest.fn(), doc: jest.fn(), runTransaction: jest.fn(), batch: jest.fn() };
  return { getFirestore: jest.fn(() => db), FieldValue: { serverTimestamp: () => 1 } };
});
jest.mock("../../services/accountDeletionGuard.js", () => ({ isAccountDeleting: jest.fn(async () => false) }));
const db = getFirestore();
const send = jest.fn();
const get = jest.fn();
const where = jest.fn(() => ({ get }));
const input = { recipientUid: "alice", title: "Milestone", body: "Earned", type: "milestone_achieved" as const };
beforeEach(() => {
  jest.clearAllMocks();
  (db.collection as jest.Mock).mockReturnValue({ where, doc: () => "log" });
  (db.doc as jest.Mock).mockReturnValue("log");
  (db.runTransaction as jest.Mock).mockImplementation(async (fn) => fn({ set: jest.fn(), get: async () => ({ get: () => null }) }));
  (db.batch as jest.Mock).mockReturnValue({ update: jest.fn(), commit: jest.fn() });
  (getMessaging as jest.Mock).mockReturnValue({ sendEachForMulticast: send });
  get.mockResolvedValue({ empty: false, docs: ["one", "two"].map((token) => ({ data: () => ({ token }), ref: token })) });
});
test("only enabled tokens are queried and successful tokens are reported", async () => {
  send.mockResolvedValue({ responses: [{ success: true }, { success: true }] });
  const result = await sendPushNotificationToUser(input);
  expect(where).toHaveBeenCalledWith("enabled", "==", true);
  expect(result).toMatchObject({ retryable: false, completedTokens: ["one", "two"], successCount: 2 });
});
test("previously completed tokens are excluded on retry", async () => {
  send.mockResolvedValue({ responses: [{ success: true }] });
  await sendPushNotificationToUser({ ...input, excludeTokens: ["one"] });
  expect(send).toHaveBeenCalledWith(expect.objectContaining({ tokens: ["two"] }));
});
test("partial and transient failures retain successful delivery progress", async () => {
  send.mockResolvedValue({ responses: [{ success: true }, { success: false, error: { code: "messaging/internal-error" } }] });
  expect(await sendPushNotificationToUser(input)).toMatchObject({ status: "partial", retryable: true, completedTokens: ["one"] });
});
test("invalid tokens are disabled and not retried", async () => {
  send.mockResolvedValue({ responses: [{ success: true }, { success: false, error: { code: "messaging/registration-token-not-registered" } }] });
  expect(await sendPushNotificationToUser(input)).toMatchObject({ retryable: false, completedTokens: ["one", "two"] });
  expect(db.batch).toHaveBeenCalled();
});
test("no enabled tokens produces no network send", async () => {
  get.mockResolvedValue({ empty: true, docs: [] });
  expect(await sendPushNotificationToUser(input)).toMatchObject({ status: "skipped_no_tokens", retryable: false });
  expect(send).not.toHaveBeenCalled();
});
test("a log failure does not retry a delivered push", async () => {
  send.mockResolvedValue({ responses: [{ success: true }, { success: true }] });
  (db.runTransaction as jest.Mock).mockRejectedValue(new Error("log unavailable"));
  expect(await sendPushNotificationToUser(input)).toMatchObject({ retryable: false, successCount: 2 });
});
