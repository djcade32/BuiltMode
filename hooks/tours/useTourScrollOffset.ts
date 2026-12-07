import { useCallback, useRef } from "react";

/**
 * Remembers how far a list has scrolled so a tour can scroll to off-screen targets.
 *
 * Without this, the tour library falls back to a measurement that doesn't work on the
 * New Architecture and the step stalls before showing a centered tooltip.
 */
export const useTourScrollOffset = () => {
  const offsetRef = useRef(0);

  const trackScrollOffset = useCallback((offsetY: number) => {
    offsetRef.current = offsetY;
  }, []);

  const getCurrentScrollOffset = useCallback(() => offsetRef.current, []);

  return { trackScrollOffset, getCurrentScrollOffset };
};
