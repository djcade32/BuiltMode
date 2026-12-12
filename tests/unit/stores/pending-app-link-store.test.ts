import { usePendingAppLinkStore as store } from "@/stores/pending-app-link-store";
import { storage } from "@/stores/mmkv-storage-wrapper";

beforeEach(() => { storage.clearAll(); store.setState({ pending: null, isHydrated: true }); });
test("persists a guest invitation across rehydration", async () => {
  store.getState().receive({ type: "friend-invitation", uid: "sender" }, null);
  const saved = storage.getString("pending-app-link")!;
  store.setState({ pending: null });
  storage.set("pending-app-link", saved);
  await store.persist.rehydrate();
  expect(store.getState().pending).toMatchObject({ destination: { uid: "sender" }, ownerUid: null });
  expect(store.getState().isHydrated).toBe(true);
});
test("new invitations replace older ones and an old screen cannot clear the new one", () => {
  store.getState().receive({ type: "friend-invitation", uid: "alice" }, "recipient");
  const first = store.getState().pending!;
  store.getState().receive({ type: "friend-invitation", uid: "bob" }, "recipient");
  store.getState().clear(first.receivedAt);
  expect(store.getState().pending?.destination).toEqual({ type: "friend-invitation", uid: "bob" });
  store.getState().clear(store.getState().pending!.receivedAt);
  expect(store.getState().pending).toBeNull();
});
test("saves workout links and ignores malformed ones", () => {
  store.getState().receive({ type: "shared-workout", sessionId: "session-1" }, null);
  store.getState().receive({ type: "shared-workout", sessionId: "../bad" }, null);
  expect(store.getState().pending?.destination).toEqual({ type: "shared-workout", sessionId: "session-1" });
});
