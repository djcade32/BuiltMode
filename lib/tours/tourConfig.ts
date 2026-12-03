import { Colors, Typography } from "@/constants/theme";
import { storage } from "@/stores/mmkv-storage-wrapper";
import { TourGuideConfig, TourStorage } from "@wrack/react-native-tour-guide";

export const TOUR_IDS = {
  logBuildEntry: "log-build-entry",
  buildWorkoutEmpty: "build-workout-empty",
  buildWorkoutExercise: "build-workout-exercise",
} as const;

export type TourId = (typeof TOUR_IDS)[keyof typeof TOUR_IDS];

// Must match the key prefix useTourPersistence uses internally.
const STORAGE_PREFIX = "@tour_guide:";

// Use our existing MMKV instance so "seen" tours survive app restarts.
export const tourStorage: TourStorage = {
  getItem: (key) => storage.getString(key) ?? null,
  setItem: (key, value) => storage.set(key, value),
  removeItem: (key) => {
    storage.remove(key);
  },
};

export const resetAllTours = () => {
  Object.values(TOUR_IDS).forEach((tourId) => storage.remove(`${STORAGE_PREFIX}${tourId}`));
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
