import { LOGO_IMAGE, useStartupLogoSize } from "@/components/system/StartupLogo";
import { Colors } from "@/constants/theme";
import { useRef } from "react";
import { Image, StyleSheet } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";

const SHRINK_MS = 550;
const PAUSE_MS = 100;
const OPEN_MS = 550;
const HOLD_MS = 300;
const FADE_MS = 200;

// How much larger than the finished logo the BM starts.
const START_SCALE = 5.2;
// The logo is drawn this much larger, then scaled down, so it stays sharp while the BM is big.
const DRAW_SCALE = 3;

// Where parts of the logo sit, as fractions of its width or height.
const MODE_LEFT = 0.4843;
const BM_LEFT = 0.3612;
const BM_RIGHT = 0.6376;
const LETTERS_BOTTOM = 0.8;

type Props = { onFinish: () => void };

/**
 * Plays over the app when it opens: a large BM shrinks, then opens into the full logo.
 * Three windows onto the same logo image make it work: BUILT, MODE and the gold line.
 */
export default function StartupAnimation({ onFinish }: Props) {
  const reduceMotion = useReducedMotion();
  const logo = useStartupLogoSize();
  const width = logo.width * DRAW_SCALE;
  const height = logo.height * DRAW_SCALE;

  const hasStarted = useRef(false);
  const shrink = useSharedValue(0);
  const open = useSharedValue(0);
  const opacity = useSharedValue(1);

  // Waits for the image, so the animation never plays on an empty screen.
  const start = () => {
    if (hasStarted.current) return;
    hasStarted.current = true;

    const easing = Easing.inOut(Easing.sin);
    const openDelay = SHRINK_MS + PAUSE_MS;
    shrink.value = withTiming(1, { duration: SHRINK_MS, easing });
    open.value = withDelay(openDelay, withTiming(1, { duration: OPEN_MS, easing }));
    opacity.value = withDelay(
      openDelay + OPEN_MS + HOLD_MS,
      withTiming(0, { duration: FADE_MS }, () => scheduleOnRN(onFinish)),
    );
  };

  const screenStyle = useAnimatedStyle(() => ({ opacity: opacity.value }));
  const logoStyle = useAnimatedStyle(() => ({
    transform: [{ scale: (START_SCALE + (1 - START_SCALE) * shrink.value) / DRAW_SCALE }],
  }));
  // BUILT slides out to the left from behind the M.
  const builtStyle = useAnimatedStyle(() => {
    const left = BM_LEFT * (1 - open.value);
    return { left: left * width, width: (MODE_LEFT - left) * width };
  });
  // MODE stays in place and is uncovered to the right.
  const modeStyle = useAnimatedStyle(() => {
    const right = BM_RIGHT + (1 - BM_RIGHT) * open.value;
    return { width: (right - MODE_LEFT) * width };
  });
  const lineStyle = useAnimatedStyle(() => {
    const left = BM_LEFT * (1 - open.value);
    const right = BM_RIGHT + (1 - BM_RIGHT) * open.value;
    return { left: left * width, width: (right - left) * width };
  });

  // StartupLogo, underneath, shows the still logo instead.
  if (reduceMotion) return null;

  const lettersHeight = height * LETTERS_BOTTOM;
  return (
    <Animated.View
      testID="startup-animation"
      style={[styles.screen, screenStyle]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Animated.View style={[{ width, height }, logoStyle]}>
        <Animated.View style={[styles.window, { top: 0, height: lettersHeight }, builtStyle]}>
          <Image source={LOGO_IMAGE} style={{ width, height }} fadeDuration={0} onLoadEnd={start} />
        </Animated.View>
        <Animated.View style={[styles.window, { top: 0, left: MODE_LEFT * width, height: lettersHeight }, modeStyle]}>
          <Image source={LOGO_IMAGE} style={{ width, height, marginLeft: -MODE_LEFT * width }} fadeDuration={0} />
        </Animated.View>
        <Animated.View style={[styles.window, { top: lettersHeight, height: height - lettersHeight }, lineStyle]}>
          <Image source={LOGO_IMAGE} style={{ width, height, marginTop: -lettersHeight }} fadeDuration={0} />
        </Animated.View>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  screen: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    backgroundColor: Colors.background.primary,
  },
  window: { position: "absolute", overflow: "hidden" },
});
