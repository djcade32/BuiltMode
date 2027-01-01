import { Colors, Typography } from "@/constants/theme";
import { storage } from "@/stores/mmkv-storage-wrapper";
import { TourGuideConfig, TourStorage } from "@wrack/react-native-tour-guide";

export const TOUR_IDS = {
  logBuildEntry: "log-build-entry",
  buildWorkoutEmpty: "build-workout-empty",
  buildWorkoutExercise: "build-workout-exercise",
  logShortcuts: "log-shortcuts",
  activeWorkout: "active-workout",
  workoutComplete: "workout-complete",
  homeIntro: "home-intro",
  feedIntro: "feed-intro",
  friendsIntro: "friends-intro",
  crewsIntro: "crews-intro",
  templateDays: "template-days",
} as const;

export type TourId = (typeof TOUR_IDS)[keyof typeof TOUR_IDS];

// Must match the key format and value useTourPersistence uses internally.
const tourStorageKey = (tourId: TourId) => `@tour_guide:${tourId}`;
const COMPLETED_VALUE = "completed";

// Use our existing MMKV instance so "seen" tours survive app restarts.
export const tourStorage: TourStorage = {
  getItem: (key) => storage.getString(key) ?? null,
  setItem: (key, value) => storage.set(key, value),
  removeItem: (key) => {
    storage.remove(key);
  },
};

// MMKV reads are synchronous, so this is safe to call during render.
export const hasSeenTour = (tourId: TourId) => storage.getString(tourStorageKey(tourId)) === COMPLETED_VALUE;

export const resetAllTours = () => {
  Object.values(TOUR_IDS).forEach((tourId) => storage.remove(tourStorageKey(tourId)));
};

export const tourConfig: TourGuideConfig = {
  showStepCounter: true,
  nextButtonText: "Next",
  prevButtonText: "Back",
  skipButtonText: "Skip",
  doneButtonText: "Got it",
  maxFontSizeMultiplier: Typography.maxFontScale.default,
  tooltipStyles: {
    backgroundColor: Colors.background.secondary,
    borderRadius: 12,
    titleColor: Colors.text.primary,
    descriptionColor: Colors.text.secondary,
    buttonTextColor: Colors.background.primary,
    primaryButtonColor: Colors.accent.primary,
    secondaryButtonColor: Colors.cardBorder,
    skipButtonColor: Colors.icon,
    titleStyle: { fontFamily: Typography.family.primary.semibold },
    descriptionStyle: { fontFamily: Typography.family.primary.medium },
    containerStyle: { borderWidth: 1, borderColor: Colors.cardBorder },
  },
  spotlightStyles: {
    overlayColor: "black",
    overlayOpacity: 0.7,
  },
};
