import NotificationInbox from "@/app/(protected)/notificationInbox";
import { clearNotifications, getNotifications, markNotificationsSeen } from "@/services/notification-inbox-service";
import { openInboxNotification } from "@/services/notification-service";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor, waitForElementToBeRemoved } from "@testing-library/react-native";
import { getDocs } from "firebase/firestore";
import { Alert } from "react-native";

const mockBack = jest.fn();
jest.mock("expo-router", () => ({ useRouter: () => ({ back: mockBack }) }));
jest.mock("@expo/vector-icons", () => ({ FontAwesome5: () => null, FontAwesome6: () => null }));
jest.mock("@/components/themed-text", () => ({ ThemedText: jest.requireActual("react-native").Text }));
jest.mock("@/stores/user-store", () => ({
  useUserStore: (selector: any) => selector({ user: { uid: "alice" } }),
}));
jest.mock("@/services/notification-service", () => ({ openInboxNotification: jest.fn() }));
jest.mock("@/services/notification-inbox-service", () => ({
  getNotifications: jest.fn(),
  markNotificationsSeen: jest.fn(),
  clearNotifications: jest.fn(),
}));
jest.mock("@/lib/firebase", () => ({ db: {}, functions: {} }));
jest.mock("firebase/firestore", () => ({
  collection: jest.fn((_db, path) => ({ path })),
  orderBy: jest.fn((...order) => ({ order })),
  startAfter: jest.fn((cursor) => ({ cursor })),
  limit: jest.fn((count) => ({ limit: count })),
  query: jest.fn((...parts) => parts),
  getDocs: jest.fn(),
}));

const notification = (id: string, createdMs: number, isUnseen = false) => ({
  id, type: "friend_request", title: `Title ${id}`, body: "Body", isUnseen,
  data: { type: "friend_request", fromUid: "bob" }, createdAt: { toMillis: () => createdMs },
});
const page = (items: unknown[], hasMore = false) => ({ items, hasMore, nextCursor: "cursor" });
const load = getNotifications as jest.Mock;
let alert: jest.SpyInstance;
let client: QueryClient;

const open = () => render(
  <QueryClientProvider client={client}><NotificationInbox /></QueryClientProvider>,
);

beforeEach(() => {
  jest.resetAllMocks();
  alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { gcTime: Infinity } } });
  (markNotificationsSeen as jest.Mock).mockResolvedValue(undefined);
  (clearNotifications as jest.Mock).mockResolvedValue(undefined);
});
afterEach(() => client.clear());

test("opening marks everything through the newest as seen and keeps new rows highlighted", async () => {
  load.mockResolvedValue(page([notification("new", 2000, true), notification("old", 1000)]));
  open();
  expect(await screen.findByLabelText(/^New\. Title new/)).toBeTruthy();
  expect(markNotificationsSeen).toHaveBeenCalledTimes(1);
  expect(markNotificationsSeen).toHaveBeenCalledWith({ throughMs: 2000 });
  expect(screen.getByLabelText(/^Title old/)).toBeTruthy();
});

test("nothing is marked when everything was already seen", async () => {
  load.mockResolvedValue(page([notification("old", 1000)]));
  open();
  await screen.findByText("Title old");
  expect(markNotificationsSeen).not.toHaveBeenCalled();
});

test("tapping closes the inbox, then opens the notification", async () => {
  load.mockResolvedValue(page([notification("n1", 1000)]));
  open();
  fireEvent.press(await screen.findByLabelText(/^Title n1/));
  expect(openInboxNotification).toHaveBeenCalledWith({ type: "friend_request", fromUid: "bob" });
  expect(mockBack.mock.invocationCallOrder[0])
    .toBeLessThan((openInboxNotification as jest.Mock).mock.invocationCallOrder[0]);
});

test("clearing one removes its row without opening it", async () => {
  load.mockResolvedValue(page([notification("n1", 2000), notification("n2", 1000)]));
  open();
  fireEvent.press(await screen.findByLabelText("Clear Title n1"));
  await waitForElementToBeRemoved(() => screen.queryByText("Title n1"));
  expect(screen.getByText("Title n2")).toBeTruthy();
  expect(clearNotifications).toHaveBeenCalledWith({ notificationId: "n1" });
  expect(openInboxNotification).not.toHaveBeenCalled();
});

test("a failed clear tells the user and brings the row back", async () => {
  load.mockResolvedValue(page([notification("n1", 2000)]));
  (clearNotifications as jest.Mock).mockRejectedValue(new Error("Offline"));
  open();
  fireEvent.press(await screen.findByLabelText("Clear Title n1"));
  await waitFor(() => expect(alert).toHaveBeenCalledWith("Unable to clear notifications", expect.any(String)));
  expect(await screen.findByText("Title n1")).toBeTruthy();
});

test("clear all asks first, then clears through the newest notification", async () => {
  load.mockResolvedValueOnce(page([notification("n1", 2000), notification("n2", 1000)])).mockResolvedValue(page([]));
  open();
  fireEvent.press(await screen.findByLabelText("Clear all notifications"));
  expect(clearNotifications).not.toHaveBeenCalled();
  const confirm = alert.mock.calls[0][2].find((button: any) => button.text === "Clear all");
  act(() => confirm.onPress());
  expect(await screen.findByText("You're all caught up.")).toBeTruthy();
  expect(clearNotifications).toHaveBeenCalledWith({ throughMs: 2000 });
  expect(screen.queryByLabelText("Clear all notifications")).toBeNull();
});

test("clearing the last loaded row loads the next page", async () => {
  load.mockResolvedValueOnce(page([notification("n1", 2000)], true)).mockResolvedValue(page([notification("n2", 1000)]));
  open();
  fireEvent.press(await screen.findByLabelText("Clear Title n1"));
  expect(await screen.findByText("Title n2")).toBeTruthy();
});

test("a load error can be retried", async () => {
  load.mockRejectedValueOnce(new Error("Offline")).mockResolvedValue(page([]));
  open();
  fireEvent.press(await screen.findByText("Unable to load notifications. Tap to retry."));
  expect(await screen.findByText("You're all caught up.")).toBeTruthy();
});

test("the service pages newest first and rebuilds the push data", async () => {
  const service = jest.requireActual("@/services/notification-inbox-service");
  const firestore = jest.requireMock("firebase/firestore");
  firestore.query.mockImplementation((...parts: unknown[]) => parts);
  firestore.startAfter.mockImplementation((cursor: unknown) => ({ cursor }));
  const document = (id: string, readAt: unknown) => ({ id, data: () => ({
    type: "friend_request", title: "T", body: "B", data: { fromUid: "bob" }, createdAt: 1, readAt,
  }) });
  const first = document("n1", null);
  (getDocs as jest.Mock).mockResolvedValue({ docs: [first, document("n2", 5)] });

  const result = await service.getNotifications({ params: { uid: "alice" }, limit: 1 });
  expect(result).toEqual({
    items: [{
      id: "n1", type: "friend_request", title: "T", body: "B", createdAt: 1, isUnseen: true,
      data: { fromUid: "bob", type: "friend_request", recipientUid: "alice" },
    }],
    nextCursor: first,
    hasMore: true,
  });
  await service.getNotifications({ params: { uid: "alice" }, limit: 1, pageParam: first });
  expect((getDocs as jest.Mock).mock.lastCall[0]).toContainEqual({ cursor: first });
});
