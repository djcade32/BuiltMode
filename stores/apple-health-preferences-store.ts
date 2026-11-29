import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { mmkvStorage } from "./mmkv-storage-wrapper";

type AppleHealthPreferences = {
  enabledByUid: Record<string, boolean>;
  setEnabled: (uid: string, enabled: boolean) => void;
};

// HealthKit belongs to the device owner. Each BuiltMode account must opt in separately.
export const useAppleHealthPreferencesStore = create<AppleHealthPreferences>()(
  persist(
    (set) => ({
      enabledByUid: {},
      setEnabled: (uid, enabled) => {
        if (!uid) return;
        set((state) => ({ enabledByUid: { ...state.enabledByUid, [uid]: enabled } }));
      },
    }),
    {
      name: "apple-health-preferences",
      storage: createJSONStorage(() => mmkvStorage),
      partialize: ({ enabledByUid }) => ({ enabledByUid }),
    },
  ),
);
