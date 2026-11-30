import { appleHealthExportKey, useAppleHealthExportStore } from "@/stores/apple-health-export-store";
import { mmkvStorage } from "@/stores/mmkv-storage-wrapper";

const job = { uid: "alice", sessionId: "s1", workout: { syncIdentifier: "builtmode:s1", activityType: "other" as const, startedAtMs: 1000, completedAtMs: 61000, durationSeconds: 60 } };
const key = appleHealthExportKey(job.uid, job.sessionId);
beforeEach(() => useAppleHealthExportStore.setState({ jobs: {} }));

test("duplicate enqueue preserves the original payload and saved receipt", () => {
  const store = useAppleHealthExportStore.getState();
  store.enqueue(job);
  store.update(key, { status: "saved" });
  store.enqueue({ ...job, workout: { ...job.workout, completedAtMs: 99000 } });
  expect(useAppleHealthExportStore.getState().jobs[key]).toEqual({ ...job, status: "saved" });
});

test("accounts have independent job keys", () => {
  useAppleHealthExportStore.getState().enqueue(job);
  useAppleHealthExportStore.getState().enqueue({ ...job, uid: "bob" });
  expect(Object.keys(useAppleHealthExportStore.getState().jobs)).toHaveLength(2);
});

test("a terminated save recovers as pending with unchanged export data", async () => {
  useAppleHealthExportStore.getState().enqueue(job);
  useAppleHealthExportStore.getState().update(key, { status: "saving" });
  const saved = await mmkvStorage.getItem("apple-health-exports");
  useAppleHealthExportStore.setState({ jobs: {} });
  await mmkvStorage.setItem("apple-health-exports", saved!);
  await useAppleHealthExportStore.persist.rehydrate();
  expect(useAppleHealthExportStore.getState().jobs[key]).toEqual({ ...job, status: "pending" });
});
