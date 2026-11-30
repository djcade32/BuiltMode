import { useAppleHealthPreferencesStore } from "@/stores/apple-health-preferences-store";
import { mmkvStorage } from "@/stores/mmkv-storage-wrapper";

beforeEach(() => useAppleHealthPreferencesStore.setState({ enabledByUid: {} }));

test("defaults to off and ignores missing account IDs", () => {
  expect(useAppleHealthPreferencesStore.getState().enabledByUid.alice === true).toBe(false);
  useAppleHealthPreferencesStore.getState().setEnabled("", true);
  expect(useAppleHealthPreferencesStore.getState().enabledByUid).toEqual({});
});

test("accounts must opt in separately", () => {
  const { setEnabled } = useAppleHealthPreferencesStore.getState();
  setEnabled("alice", true);
  expect(useAppleHealthPreferencesStore.getState().enabledByUid.bob === true).toBe(false);
  setEnabled("bob", true);
  setEnabled("alice", false);
  expect(useAppleHealthPreferencesStore.getState().enabledByUid).toEqual({ alice: false, bob: true });
});

test("preferences survive rehydration", async () => {
  useAppleHealthPreferencesStore.getState().setEnabled("alice", true);
  const saved = await mmkvStorage.getItem("apple-health-preferences");
  useAppleHealthPreferencesStore.setState({ enabledByUid: {} });
  await mmkvStorage.setItem("apple-health-preferences", saved!);
  await useAppleHealthPreferencesStore.persist.rehydrate();
  expect(useAppleHealthPreferencesStore.getState().enabledByUid.alice).toBe(true);
});
