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
const noUnseen = { get: async () => ({ data: () => ({ count: 0 }) }) };
const where = jest.fn(() => ({ get, count: () => noUnseen }));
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
describe("app icon badge", () => {
  const countGet = jest.fn();
  const existingGet = jest.fn();
  const sentPayload = () => send.mock.lastCall[0];
  beforeEach(() => {
    send.mockResolvedValue({ responses: [{ success: true }, { success: true }] });
    // Push tokens are read through where(...).get(); unseen notifications through where(...).count().get().
    where.mockImplementation(() => ({ get, count: () => ({ get: countGet }) }));
    countGet.mockResolvedValue({ data: () => ({ count: 2 }) });
    (db.doc as jest.Mock).mockReturnValue({ get: existingGet });
    existingGet.mockResolvedValue({ exists: false });
  });
  test("the badge is the unseen count plus the notification being sent", async () => {
    await sendPushNotificationToUser(input);
    expect(where).toHaveBeenCalledWith("readAt", "==", null);
    expect(sentPayload().apns.payload.aps.badge).toBe(3);
    expect(sentPayload().android.notification.notificationCount).toBe(3);
  });
  test("a retry whose inbox entry already exists is not counted twice", async () => {
    existingGet.mockResolvedValue({ exists: true });
    await sendPushNotificationToUser({ ...input, logId: "milestone-1" });
    expect(db.doc).toHaveBeenCalledWith("users/alice/notifications/milestone-1");
    expect(sentPayload().apns.payload.aps.badge).toBe(2);
  });
  test("the badge is capped at 99", async () => {
    countGet.mockResolvedValue({ data: () => ({ count: 150 }) });
    await sendPushNotificationToUser(input);
    expect(sentPayload().apns.payload.aps.badge).toBe(99);
  });
  test("a failed count still sends the push without a badge", async () => {
    countGet.mockRejectedValue(new Error("count unavailable"));
    jest.spyOn(console, "warn").mockImplementation(() => {});
    expect(await sendPushNotificationToUser(input)).toMatchObject({ status: "sent", successCount: 2 });
    expect(sentPayload().apns.payload.aps.badge).toBeUndefined();
  });
});
