import { getUpdateStatus, parseVersionPolicy, UPDATE_DISMISS_INTERVAL, VersionPlatform, VersionPolicy } from "@/lib/app-version";
import { nativeApplicationVersion } from "expo-application";
import { Platform } from "react-native";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { mmkvStorage } from "./mmkv-storage-wrapper";

type VersionStore = {
  policies: Partial<Record<VersionPlatform, VersionPolicy | null>>;
  dismissals: Partial<Record<VersionPlatform, { version: string; at: number }>>;
  promptVisible: boolean;
  setPolicy: (platform: VersionPlatform, policy: VersionPolicy | null) => void;
  dismiss: (platform: VersionPlatform, version: string) => void;
};

export const useAppVersionStore = create<VersionStore>()(persist((set) => ({
  policies: {},
  dismissals: {},
  promptVisible: false,
  setPolicy: (platform, policy) => set((state) => ({ policies: { ...state.policies, [platform]: policy } })),
  dismiss: (platform, version) => set((state) => ({
    dismissals: { ...state.dismissals, [platform]: { version, at: Date.now() } },
  })),
}), {
  name: "app-version-policy",
  storage: createJSONStorage(() => mmkvStorage),
  partialize: ({ policies, dismissals }) => ({ policies, dismissals }),
}));

export function getVersionPlatform(): VersionPlatform | null {
  return Platform.OS === "ios" || Platform.OS === "android" ? Platform.OS : null;
}

export function isAppUpdateRequired(): boolean {
  const platform = getVersionPlatform();
  if (!platform) return false;
  const policy = parseVersionPolicy(useAppVersionStore.getState().policies[platform], platform);
  return getUpdateStatus(nativeApplicationVersion, policy) === "required";
}

export function isOptionalUpdateDismissed(
  dismissal: { version: string; at: number } | undefined,
  version: string,
  now = Date.now(),
): boolean {
  return dismissal?.version === version && Number.isFinite(dismissal.at)
    && now >= dismissal.at && now - dismissal.at < UPDATE_DISMISS_INTERVAL;
}
