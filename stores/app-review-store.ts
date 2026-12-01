import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { mmkvStorage } from "./mmkv-storage-wrapper";

export type ReviewOpportunity = { uid: string; sessionId: string };
type ReviewStore = {
  pending: ReviewOpportunity | null;
  lastQueuedSessionByUid: Record<string, string>;
  lastAppReviewRequestedAtByUid: Record<string, number>;
  deviceRequestTimes: number[];
  queue: (uid: string, sessionId: string) => void;
  clear: (opportunity: ReviewOpportunity) => void;
  recordRequest: (uid: string, now: number) => void;
};

export const useAppReviewStore = create<ReviewStore>()(persist((set) => ({
  pending: null,
  lastQueuedSessionByUid: {},
  lastAppReviewRequestedAtByUid: {},
  deviceRequestTimes: [],
  queue: (uid, sessionId) => set((state) => {
    if (!uid || !sessionId || state.lastQueuedSessionByUid[uid] === sessionId) return state;
    return { pending: { uid, sessionId }, lastQueuedSessionByUid: { ...state.lastQueuedSessionByUid, [uid]: sessionId } };
  }),
  clear: ({ uid, sessionId }) => set((state) =>
    state.pending?.uid === uid && state.pending.sessionId === sessionId ? { pending: null } : state),
  recordRequest: (uid, now) => set((state) => ({
    lastAppReviewRequestedAtByUid: { ...state.lastAppReviewRequestedAtByUid, [uid]: now },
    deviceRequestTimes: [...state.deviceRequestTimes.filter((time) => now - time < 365 * 86400000), now],
  })),
}), {
  name: "app-review-history",
  storage: createJSONStorage(() => mmkvStorage),
  // Opportunities are only valid in the current app session.
  partialize: ({ lastAppReviewRequestedAtByUid, deviceRequestTimes }) => ({ lastAppReviewRequestedAtByUid, deviceRequestTimes }),
}));
