import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { AppLinkDestination, invitationDestination } from "@/lib/utils/appLinks";
import { mmkvStorage } from "./mmkv-storage-wrapper";

type PendingLink = { destination: AppLinkDestination; ownerUid: string | null; receivedAt: number };
type PendingLinkStore = {
  pending: PendingLink | null;
  isHydrated: boolean;
  setHydrated: () => void;
  receive: (destination: AppLinkDestination, ownerUid: string | null) => void;
  claim: (ownerUid: string) => void;
  clear: (receivedAt: number) => void;
};

export const usePendingAppLinkStore = create<PendingLinkStore>()(persist(
  (set) => ({
    pending: null,
    isHydrated: false,
    setHydrated: () => set({ isHydrated: true }),
    receive: (destination, ownerUid) => {
      if (destination.type !== "friend-invitation" || !invitationDestination(destination.uid)) return;
      set((state) => ({ pending: { destination, ownerUid, receivedAt: Math.max(Date.now(), (state.pending?.receivedAt ?? 0) + 1) } }));
    },
    claim: (ownerUid) => set((state) => state.pending && !state.pending.ownerUid
      ? { pending: { ...state.pending, ownerUid } } : state),
    // Do not let an older screen clear a newer invitation.
    clear: (receivedAt) => set((state) => state.pending?.receivedAt === receivedAt ? { pending: null } : state),
  }),
  {
    name: "pending-app-link",
    storage: createJSONStorage(() => mmkvStorage),
    partialize: ({ pending }) => ({ pending }),
    onRehydrateStorage: () => (state) => state?.setHydrated(),
  },
));
