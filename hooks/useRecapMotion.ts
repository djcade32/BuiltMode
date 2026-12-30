import * as Haptics from "expo-haptics";
import { useEffect, useState } from "react";
import { Easing, useReducedMotion, useSharedValue, withDelay, withTiming } from "react-native-reanimated";

const COUNT_UP_MS = 800;
/** The longest a group of pieces takes to start, however many there are. */
const MAX_STAGGER_MS = 700;

/** When to start the piece at `index`, so a group appears one after another. */
export const getStagger = (index: number, count: number, step: number) =>
  index * Math.min(step, MAX_STAGGER_MS / count);

/**
 * Goes from 0 to 1 once, after `delay` milliseconds.
 * It starts at 1 when there is no delay to wait for (`undefined`) or the phone has Reduce Motion on.
 */
export function useEntrance(delay: number | undefined, duration = 300) {
  const reduceMotion = useReducedMotion();
  const isStatic = reduceMotion || delay === undefined;
  const progress = useSharedValue(isStatic ? 1 : 0);

  useEffect(() => {
    if (isStatic) return;
    progress.value = withDelay(delay, withTiming(1, { duration, easing: Easing.out(Easing.cubic) }));
  }, [delay, duration, isStatic, progress]);

  return progress;
}

/** Counts from 0 up to `target` once. */
export function useCountUp(target: number): number {
  const reduceMotion = useReducedMotion();
  const [count, setCount] = useState(reduceMotion ? target : 0);

  useEffect(() => {
    if (reduceMotion) return;
    const start = Date.now();
    let frame = requestAnimationFrame(function update() {
      const progress = Math.min(1, (Date.now() - start) / COUNT_UP_MS);
      // Slows down as it reaches the target.
      setCount(Math.round(target * (1 - (1 - progress) ** 3)));
      if (progress < 1) frame = requestAnimationFrame(update);
    });
    return () => cancelAnimationFrame(frame);
  }, [reduceMotion, target]);

  return count;
}

/** One light tap after `delay` milliseconds, or none if the user leaves the screen first. */
export function useDelayedTap(delay: number) {
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    if (reduceMotion) return;
    const timer = setTimeout(() => {
      // Some devices can't vibrate, which is fine.
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
    }, delay);
    return () => clearTimeout(timer);
  }, [delay, reduceMotion]);
}
