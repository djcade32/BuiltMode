import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { mmkvStorage } from "./mmkv-storage-wrapper";

type AppleHealthPreferences = {
  enabledByUid: Record<string, boolean>;
  calorieAccessAskedByUid: Record<string, boolean>;
  setEnabled: (uid: string, enabled: boolean) => void;
  markCalorieAccessAsked: (uid: string) => void;
};

// HealthKit belongs to the device owner. Each BuiltMode account must opt in separately.
export const useAppleHealthPreferencesStore = create<AppleHealthPreferences>()(
  persist(
    (set) => ({
      enabledByUid: {},
      calorieAccessAskedByUid: {},
      setEnabled: (uid, enabled) => {
        if (!uid) return;
        set((state) => ({
          enabledByUid: { ...state.enabledByUid, [uid]: enabled },
          // Connecting requests calorie access too, so there is no need to ask again.
          ...(enabled ? { calorieAccessAskedByUid: { ...state.calorieAccessAskedByUid, [uid]: true } } : {}),
        }));
      },
      markCalorieAccessAsked: (uid) =>
        set((state) => ({ calorieAccessAskedByUid: { ...state.calorieAccessAskedByUid, [uid]: true } })),
    }),
    {
      name: "apple-health-preferences",
      storage: createJSONStorage(() => mmkvStorage),
      partialize: ({ enabledByUid, calorieAccessAskedByUid }) => ({ enabledByUid, calorieAccessAskedByUid }),
    },
  ),
);
