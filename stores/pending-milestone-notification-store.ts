import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { milestoneRequestSchema } from "@/packages/shared/src/schemas/milestone";
import { mmkvStorage } from "./mmkv-storage-wrapper";

type Pending = { uid: string; milestoneId: string; receivedAt: number };
type State = {
  pending: Pending | null;
  handled: string[];
  isHydrated: boolean;
  setHydrated: () => void;
  receive: (uid: string, milestoneId: string) => void;
  clear: (receivedAt: number) => void;
};
export const usePendingMilestoneNotificationStore = create<State>()(persist((set) => ({
  pending: null, handled: [], isHydrated: false,
  setHydrated: () => set({ isHydrated: true }),
  receive: (uid, milestoneId) => {
    if (!uid || !milestoneRequestSchema.safeParse({ id: milestoneId }).success) return;
    set((state) => state.handled.includes(`${uid}:${milestoneId}`) ? state : {
      pending: { uid, milestoneId, receivedAt: Math.max(Date.now(), (state.pending?.receivedAt ?? 0) + 1) },
    });
  },
  clear: (receivedAt) => set((state) => state.pending?.receivedAt !== receivedAt ? state : {
    pending: null,
    handled: [...state.handled, `${state.pending.uid}:${state.pending.milestoneId}`].slice(-100),
  }),
}), {
  name: "pending-milestone-notification",
  storage: createJSONStorage(() => mmkvStorage),
  partialize: ({ pending, handled }) => ({ pending, handled }),
  onRehydrateStorage: () => (state) => state?.setHydrated(),
}));
