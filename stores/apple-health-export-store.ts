import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { mmkvStorage } from "./mmkv-storage-wrapper";
import type { AppleHealthWorkoutInput } from "@/modules/builtmode-healthkit";

export type AppleHealthExportJob = {
  uid: string;
  sessionId: string;
  workout: AppleHealthWorkoutInput;
  // "skipped" is final: another app, such as a watch, already logged this workout.
  status: "pending" | "saving" | "saved" | "skipped" | "failed" | "blocked";
  message?: string;
};
export const appleHealthExportKey = (uid: string, sessionId: string) => JSON.stringify([uid, sessionId]);

type ExportStore = {
  jobs: Record<string, AppleHealthExportJob>;
  enqueue: (job: Omit<AppleHealthExportJob, "status">) => void;
  update: (key: string, change: Pick<AppleHealthExportJob, "status" | "message">) => void;
};

export const useAppleHealthExportStore = create<ExportStore>()(persist(
  (set) => ({
    jobs: {},
    enqueue: (job) => set((state) => {
      const key = appleHealthExportKey(job.uid, job.sessionId);
      if (state.jobs[key]) return state;
      return { jobs: { ...state.jobs, [key]: { ...job, status: "pending" } } };
    }),
    update: (key, change) => set((state) => {
      const job = state.jobs[key];
      if (!job) return state;
      return { jobs: { ...state.jobs, [key]: { ...job, ...change } } };
    }),
  }),
  {
    name: "apple-health-exports",
    storage: createJSONStorage(() => mmkvStorage),
    // A terminated native write may have succeeded. Retrying uses the same sync ID/version.
    partialize: ({ jobs }) => ({ jobs: Object.fromEntries(Object.entries(jobs).map(([key, job]) => [
      key, job.status === "saving" ? { ...job, status: "pending" } : job,
    ])) }),
  },
));
