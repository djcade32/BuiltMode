import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { mmkvStorage } from "./mmkv-storage-wrapper";

type AppleHealthPreferences = {
  enabledByUid: Record<string, boolean>;
  // Whether the account was asked to let BuiltMode read both calories and workouts.
  readAccessAskedByUid: Record<string, boolean>;
  setEnabled: (uid: string, enabled: boolean) => void;
  markReadAccessAsked: (uid: string) => void;
};

// HealthKit belongs to the device owner. Each BuiltMode account must opt in separately.
export const useAppleHealthPreferencesStore = create<AppleHealthPreferences>()(
  persist(
    (set) => ({
      enabledByUid: {},
      readAccessAskedByUid: {},
      setEnabled: (uid, enabled) => {
        if (!uid) return;
        set((state) => ({
          enabledByUid: { ...state.enabledByUid, [uid]: enabled },
          // Connecting requests read access too, so there is no need to ask again.
          ...(enabled ? { readAccessAskedByUid: { ...state.readAccessAskedByUid, [uid]: true } } : {}),
        }));
      },
      markReadAccessAsked: (uid) =>
        set((state) => ({ readAccessAskedByUid: { ...state.readAccessAskedByUid, [uid]: true } })),
    }),
    {
      name: "apple-health-preferences",
      storage: createJSONStorage(() => mmkvStorage),
      partialize: ({ enabledByUid, readAccessAskedByUid }) => ({ enabledByUid, readAccessAskedByUid }),
    },
  ),
);
