import { Platform } from "react-native";
import { uploadImageAsync } from "@/lib/firestorage";
import {
  CreateUserProfileRequest,
  CreateUserProfileResponse,
  Goal,
  Metrics,
  WeeklyTargetDays,
} from "@/packages/shared/src";
import { createUserProfile } from "@/services/user-service";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { useAuthStore } from "./auth-store";
import { mmkvStorage } from "./mmkv-storage-wrapper";
import { usePendingAppLinkStore } from "./pending-app-link-store";

type OnboardingStore = {
  username: string | undefined;
  goal: Goal | undefined;
  /** Calendar date like "1995-06-14", or undefined if skipped. */
  birthday: string | undefined;
  metrics: Metrics | null | undefined;
  weeklyStandard: WeeklyTargetDays | undefined;
  avatarUrl: string | null | undefined;
  homeTimezone: string | undefined;
  automaticallyShareMilestones: boolean;
  milestoneSharingUid: string | undefined;
  setAutomaticallyShareMilestones: (enabled: boolean) => void;
  numOfScreens: number;
  currentScreen: number;
  isCreatingUser: boolean;
  nextScreen: () => void;
  prevScreen: () => void;
  setUsername: (username: string) => void;
  setGoal: (goal: Goal) => void;
  setBirthday: (birthday: string | undefined) => void;
  setMetrics: (metric: Metrics | null) => void;
  setWeeklyStandard: (weeklyStandard: WeeklyTargetDays) => void;
  setAvatarUrl: (url: string | null) => void;
  setHomeTimezone: (homeTimezone: string) => void;
  createUserProfile: () => Promise<CreateUserProfileResponse | undefined>;
  resetState: () => void;
};

// The friend invite link this person opened before finishing onboarding, if any.
// The link stays pending so Find Friends can still show the invite afterwards.
const getPendingInviterUid = (accountUid: string) => {
  const pending = usePendingAppLinkStore.getState().pending;
  if (pending?.destination.type !== "friend-invitation") return undefined;
  if (pending.ownerUid && pending.ownerUid !== accountUid) return undefined;
  return pending.destination.uid;
};

const getInitialValues = () => ({
  username: undefined,
  goal: undefined,
  birthday: undefined,
  metrics: undefined,
  weeklyStandard: undefined,
  avatarUrl: undefined,
  homeTimezone: undefined,
  automaticallyShareMilestones: false,
  milestoneSharingUid: undefined,
  numOfScreens: Platform.OS === "ios" || Platform.OS === "android" ? 12 : 11,
  currentScreen: 1,
  isCreatingUser: false,
});

export const useOnboardingStore = create<OnboardingStore>()(
  persist(
    (set, get) => ({
      ...getInitialValues(),
      nextScreen: () => {
        const screenNum = get().currentScreen + 1;
        if (screenNum > get().numOfScreens) return;
        set({
          currentScreen: screenNum,
        });
      },
      prevScreen: () => {
        const screenNum = get().currentScreen;
        if (screenNum === 0) return;
        set({
          currentScreen: get().currentScreen - 1,
        });
      },
      setAutomaticallyShareMilestones: (enabled: boolean) => {
        set({ automaticallyShareMilestones: enabled, milestoneSharingUid: useAuthStore.getState().user?.uid });
      },
      setUsername: (username: string) => {
        set({
          username,
        });
      },
      setGoal: (goal: Goal) => {
        set({
          goal,
        });
      },
      setBirthday: (birthday: string | undefined) => {
        set({
          birthday,
        });
      },
      setMetrics: (metrics: Metrics | null) => {
        set({
          metrics,
        });
      },
      setHomeTimezone: (homeTimezone: string) => {
        set({
          homeTimezone,
        });
      },
      setAvatarUrl: (url: string | null) => {
        set({
          avatarUrl: url,
        });
      },
      setWeeklyStandard: (weeklyStandard: WeeklyTargetDays) => {
        set({
          weeklyStandard,
        });
      },
      createUserProfile: async () => {
        try {
          set({
            isCreatingUser: true,
          });
          const { avatarUrl, username, goal, birthday, metrics, weeklyStandard, homeTimezone, automaticallyShareMilestones, milestoneSharingUid, resetState } = get();
          if (!username || !goal || !weeklyStandard || !homeTimezone) return;
          const accountUid = useAuthStore.getState().user?.uid;
          const displayName = useAuthStore.getState().user?.name;
          if (!displayName) {
            console.warn("No display name available for user profile");
            return;
          }
          let convertedUrl = undefined;
          if (avatarUrl) {
            const uid = useAuthStore.getState().user?.uid;
            if (!uid) {
              console.warn("No User uid, could not upload avatar");
              return;
            }
            convertedUrl = (await uploadImageAsync(avatarUrl, `user-avatars/${uid}`)) ?? null;
            if (!convertedUrl) {
              console.warn("Avatar upload failed; creating profile without avatar");
            }
          }

          if (!accountUid || useAuthStore.getState().user?.uid !== accountUid) return;
          const invitedByUid = getPendingInviterUid(accountUid);
          const user: CreateUserProfileRequest = {
            username,
            ...(convertedUrl && { avatarUrl: convertedUrl }),
            displayName: displayName ?? "",
            goal,
            ...(birthday && { birthday }),
            ...(metrics && { metrics }),
            weeklyTargetDays: weeklyStandard,
            homeTimezone,
            automaticallyShareMilestones: milestoneSharingUid === accountUid && automaticallyShareMilestones,
            ...(invitedByUid && { invitedByUid }),
          };

          const response = await createUserProfile(user);
          if (useAuthStore.getState().user?.uid !== accountUid) return;
          resetState();
          return response;
        } catch (error) {
          throw error;
        } finally {
          set({
            isCreatingUser: false,
          });
        }
      },
      resetState: () => {
        set({
          ...getInitialValues(),
        });
      },
    }),
    {
      name: "onboarding-storage",
      storage: createJSONStorage(() => mmkvStorage),
      // Onboarding intentionally starts fresh after hydration, including step counts.
      merge: (_persistedState, currentState) => ({ ...currentState, ...getInitialValues() }),
      partialize: () => ({
        ...getInitialValues(),
      }),
    },
  ),
);
