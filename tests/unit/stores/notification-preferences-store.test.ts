import { useNotificationPreferencesStore, wantsNotifications } from "@/stores/notification-preferences-store";
import { mmkvStorage } from "@/stores/mmkv-storage-wrapper";

beforeEach(() => useNotificationPreferencesStore.setState({ enabledByUid: {} }));

test("accounts without an explicit preference retain existing permission behavior", () => {
  expect(wantsNotifications("alice")).toBe(true);
});

test("preferences are isolated by account", () => {
  useNotificationPreferencesStore.getState().setEnabled("alice", false);
  expect(wantsNotifications("alice")).toBe(false);
  expect(wantsNotifications("bob")).toBe(true);
  useNotificationPreferencesStore.getState().setEnabled("bob", true);
  expect(wantsNotifications("alice")).toBe(false);
});

test("opt-out survives persistence and rehydration", async () => {
  useNotificationPreferencesStore.getState().setEnabled("alice", false);
  const saved = await mmkvStorage.getItem("notification-preferences");
  useNotificationPreferencesStore.setState({ enabledByUid: {} });
  await mmkvStorage.setItem("notification-preferences", saved!);
  await useNotificationPreferencesStore.persist.rehydrate();
  expect(wantsNotifications("alice")).toBe(false);
});
