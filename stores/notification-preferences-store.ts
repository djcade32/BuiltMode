import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { mmkvStorage } from "./mmkv-storage-wrapper";

type NotificationPreferences = {
  enabledByUid: Record<string, boolean>;
  setEnabled: (uid: string, enabled: boolean) => void;
};

// Local to this installation; signing out must not erase an account's choice.
export const useNotificationPreferencesStore = create<NotificationPreferences>()(
  persist(
    (set) => ({
      enabledByUid: {},
      setEnabled: (uid, enabled) => set((state) => ({
        enabledByUid: { ...state.enabledByUid, [uid]: enabled },
      })),
    }),
    {
      name: "notification-preferences",
      storage: createJSONStorage(() => mmkvStorage),
      partialize: ({ enabledByUid }) => ({ enabledByUid }),
    },
  ),
);

export function wantsNotifications(uid: string): boolean {
  // Preserve existing permissions unless this account explicitly opts out.
  return useNotificationPreferencesStore.getState().enabledByUid[uid] !== false;
}
