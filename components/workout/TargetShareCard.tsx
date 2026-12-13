import {
  CardText,
  SHARE_CARD_HEIGHT,
  SHARE_CARD_WIDTH,
  ShareCardFooter,
  shareCardStyles,
} from "@/components/workout/WorkoutShareCard";
import { Colors, Typography } from "@/constants/theme";
import type { ShareCardTarget } from "@/lib/utils/buildWorkoutShareCard";
import { forwardRef } from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Defs, Line, LinearGradient, RadialGradient, Rect, Stop } from "react-native-svg";

type Props = {
  target: ShareCardTarget;
  handle?: string;
  /** Called once the logo has loaded, so the image isn't captured without it. */
  onReady?: () => void;
};

/** Share image for the workout that reached the weekly target. It's about the week, not the workout. */
const TargetShareCard = forwardRef<View, Props>(({ target, handle, onReady }, ref) => {
  const { days, streakWeeks, weekLine, finishLine } = target;
  return (
    <View ref={ref} collapsable={false} style={shareCardStyles.card}>
      <Svg style={StyleSheet.absoluteFill} width={SHARE_CARD_WIDTH} height={SHARE_CARD_HEIGHT}>
        <Defs>
          <RadialGradient id="targetGlow" cx="100%" cy="0%" rx="110%" ry="90%" fx="100%" fy="0%">
            <Stop offset="0" stopColor="#3A3019" />
            <Stop offset="0.45" stopColor={Colors.background.secondary} />
            <Stop offset="1" stopColor={Colors.background.primary} />
          </RadialGradient>
          <LinearGradient id="targetStreak" x1="0" y1="1" x2="1" y2="0">
            <Stop offset="0" stopColor={Colors.accent.primary} stopOpacity="0" />
            <Stop offset="1" stopColor={Colors.accent.primary} stopOpacity="0.7" />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#targetGlow)" />
        <Line x1={250} y1={110} x2={370} y2={-30} stroke="url(#targetStreak)" strokeWidth={2} />
        <Line x1={272} y1={118} x2={392} y2={-22} stroke="url(#targetStreak)" strokeWidth={2} />
      </Svg>

      <CardText style={shareCardStyles.eyebrow}>WEEKLY TARGET MET</CardText>
      <CardText style={styles.week}>{weekLine}</CardText>
      <CardText style={styles.count}>
        {days}
        <CardText style={styles.countTarget}>/{days}</CardText>
      </CardText>
      <View style={styles.bars}>
        {Array.from({ length: days }, (_, index) => <View key={index} style={styles.bar} />)}
      </View>
      <CardText style={styles.said}>SAID {days}. DID {days}.</CardText>
      <CardText style={styles.finish} numberOfLines={2}>{finishLine}</CardText>

      {streakWeeks > 0 ? <CardText style={styles.streak}>{streakWeeks}-WEEK STREAK</CardText> : null}
      <ShareCardFooter handle={handle} onReady={onReady} />
    </View>
  );
});

TargetShareCard.displayName = "TargetShareCard";
export default TargetShareCard;

const styles = StyleSheet.create({
  week: { fontFamily: Typography.family.primary.medium, fontSize: 10, color: Colors.text.secondary, marginTop: 5 },
  // The line is taller than the digits so iOS doesn't clip them; the margins take that space back.
  count: {
    fontFamily: Typography.family.tertiary.regular,
    fontSize: 132,
    lineHeight: 140,
    letterSpacing: -5,
    includeFontPadding: false,
    color: Colors.text.primary,
    marginTop: 6,
    marginBottom: -14,
    marginLeft: -5,
  },
  countTarget: { color: Colors.accent.primary },
  bars: { flexDirection: "row", gap: 6, marginTop: 22 },
  bar: { flex: 1, height: 7, borderRadius: 4, backgroundColor: Colors.accent.primary },
  said: {
    fontFamily: Typography.family.tertiary.regular,
    fontSize: 24,
    lineHeight: 30,
    color: Colors.text.primary,
    marginTop: 20,
  },
  finish: {
    fontFamily: Typography.family.primary.medium,
    fontSize: 12,
    lineHeight: 18,
    color: Colors.text.secondary,
    marginTop: 5,
  },
  streak: {
    position: "absolute",
    left: 32,
    bottom: 68,
    fontFamily: Typography.family.primary.semibold,
    fontSize: 10,
    letterSpacing: 0.9,
    color: Colors.accent.primary,
  },
});
