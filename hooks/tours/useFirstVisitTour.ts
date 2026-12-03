import { tourConfig, tourStorage, TourId } from "@/lib/tours/tourConfig";
import { ScrollableRef, TourStep, useTourPersistence } from "@wrack/react-native-tour-guide";
import { useFocusEffect } from "expo-router";
import { useCallback } from "react";

// Give the screen's fade transition time to finish so targets measure correctly.
const START_DELAY_MS = 400;

type Options = {
  enabled?: boolean;
  scrollRef?: ScrollableRef;
  /** Required with scrollRef so the tour can scroll to off-screen targets (see useTourScrollOffset). */
  getCurrentScrollOffset?: () => number;
};

/**
 * Shows a tour the first time a screen is focused (and `enabled` is true).
 * The tour is remembered as seen whether the user finishes it or skips it.
 */
export const useFirstVisitTour = (
  tourId: TourId,
  steps: TourStep[],
  { enabled = true, scrollRef, getCurrentScrollOffset }: Options = {},
) => {
  const { startTour, markCompleted, isActive } = useTourPersistence(tourStorage);

  useFocusEffect(
    useCallback(() => {
      if (!enabled || isActive) return;

      const timeout = setTimeout(() => {
        void startTour(steps, {
          ...tourConfig,
          tourId,
          scrollRef,
          getCurrentScrollOffset,
          onTourEnd: () => void markCompleted(tourId),
        });
      }, START_DELAY_MS);

      return () => clearTimeout(timeout);
    }, [enabled, isActive, startTour, markCompleted, tourId, steps, scrollRef, getCurrentScrollOffset]),
  );
};
