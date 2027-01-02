import {
  CardText,
  SHARE_CARD_HEIGHT,
  SHARE_CARD_WIDTH,
  ShareCardFooter,
  shareCardStyles,
} from "@/components/workout/WorkoutShareCard";
import { Colors, Typography } from "@/constants/theme";
import type { ShareCardRun, ShareCardWeek } from "@/lib/utils/buildWorkoutShareCard";
import { forwardRef } from "react";
import { Image, StyleSheet, View } from "react-native";
import Svg, { Defs, RadialGradient, Rect, Stop } from "react-native-svg";

/** Same width as the other cards, so it exports at 1080 wide, but only as tall as its content. */
export const RUN_STICKER_HEIGHT = 340;

const logo = require("@/assets/images/full_logo.png");
const LOGO_RATIO = 5270 / 893;

const CHART_WIDTH = 288;
const CHART_HEIGHT = 112;
const BAR_WIDTH = 4;
/** Extra room so the bars' dark edge isn't cut off. */
const CHART_PADDING = 2;

/**
 * Every run uses the same scale, so a steady run looks steady. Average speed is a little over
 * half height, and only a big change, such as a walk break, reaches the top or bottom.
 */
export function getBarHeight(speed: number): number {
  const height = 0.55 + (speed - 1) * 1.6;
  return CHART_HEIGHT * Math.min(1, Math.max(0.06, height));
}

const PaceBars = ({ speeds, isSeeThrough }: { speeds: number[]; isSeeThrough: boolean }) => {
  const gap = (CHART_WIDTH - BAR_WIDTH) / Math.max(1, speeds.length - 1);
  const renderBars = (edge: number, fill: string) =>
    speeds.map((speed, index) => {
      const height = getBarHeight(speed) + edge * 2;
      return (
        <Rect
          key={`${edge}-${index}`}
          x={CHART_PADDING + index * gap - edge}
          y={CHART_PADDING + (CHART_HEIGHT - height) / 2}
          width={BAR_WIDTH + edge * 2}
          height={height}
          rx={BAR_WIDTH / 2 + edge}
          fill={fill}
        />
      );
    });

  return (
    <Svg width={CHART_WIDTH + CHART_PADDING * 2} height={CHART_HEIGHT + CHART_PADDING * 2}>
      {/* A thin dark edge, or the gold would fade into a sunrise photo. */}
      {isSeeThrough ? renderBars(1, "rgba(0,0,0,0.5)") : null}
      {renderBars(0, Colors.accent.primary)}
    </Svg>
  );
};

/** The dark background with a gold corner, as on the other share images. */
export const RunCardBackground = () => (
  <Svg style={StyleSheet.absoluteFill} width={SHARE_CARD_WIDTH} height={SHARE_CARD_HEIGHT}>
    <Defs>
      <RadialGradient id="runGlow" cx="100%" cy="0%" rx="110%" ry="80%" fx="100%" fy="0%">
        <Stop offset="0" stopColor="#2A2416" />
        <Stop offset="0.4" stopColor={Colors.background.secondary} />
        <Stop offset="1" stopColor={Colors.background.primary} />
      </RadialGradient>
    </Defs>
    <Rect width="100%" height="100%" fill="url(#runGlow)" />
  </Svg>
);

type Props = {
  run: ShareCardRun;
  week?: ShareCardWeek;
  handle?: string;
  /** Leaves out the background, so the image can go over a photo. */
  isSeeThrough?: boolean;
  /** Called once the logo has loaded, so the image isn't captured without it. */
  onReady?: () => void;
};

/** Share image for a GPS run. Each bar is an equal part of the run, and taller means faster. */
const RunSignatureCard = forwardRef<View, Props>(({ run, week, handle, isSeeThrough = false, onReady }, ref) => {
  const shadow = isSeeThrough && styles.shadow;
  const muted = [isSeeThrough ? styles.mutedOnPhoto : styles.muted, shadow];

  return (
    <View ref={ref} collapsable={false} style={isSeeThrough ? styles.sticker : [shareCardStyles.card, styles.card]}>
      {isSeeThrough ? null : <RunCardBackground />}
      <PaceBars speeds={run.paceSignature ?? []} isSeeThrough={isSeeThrough} />
      <CardText style={[styles.distance, shadow]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
        {run.distance}
      </CardText>
      <CardText style={[styles.unit, muted]}>{run.unit}</CardText>

      <View style={styles.stats}>
        {run.stats.map(({ label, value }) => (
          <View key={label} style={styles.stat}>
            <CardText style={[styles.statValue, shadow]}>{value}</CardText>
            <CardText style={[styles.statLabel, muted]}>{label}</CardText>
          </View>
        ))}
        {week?.kind === "official" ? (
          <View style={styles.stat}>
            <CardText style={[styles.statValue, shadow]}>
              {week.activeDays}
              <CardText style={styles.target}>/{week.targetDays}</CardText>
            </CardText>
            <CardText style={[styles.statLabel, muted]}>THIS WEEK</CardText>
          </View>
        ) : null}
      </View>

      {isSeeThrough ? (
        <>
          {/* No fade-in on Android, or the logo could be captured half transparent. */}
          <Image
            source={logo}
            style={styles.logo}
            resizeMode="contain"
            fadeDuration={0}
            onLoad={onReady}
            onError={onReady}
            accessibilityLabel="BuiltMode"
          />
          {handle ? <CardText style={[styles.handle, muted]} numberOfLines={1}>{handle}</CardText> : null}
        </>
      ) : (
        <ShareCardFooter handle={handle} onReady={onReady} />
      )}
    </View>
  );
});

RunSignatureCard.displayName = "RunSignatureCard";
export default RunSignatureCard;

const styles = StyleSheet.create({
  card: { alignItems: "center", paddingTop: 64 },
  // No background color, so the exported PNG is see-through around the content.
  sticker: {
    width: SHARE_CARD_WIDTH,
    height: RUN_STICKER_HEIGHT,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 32,
    backgroundColor: "transparent",
  },
  shadow: { textShadowColor: "rgba(0,0,0,0.6)", textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 6 },
  muted: { color: Colors.text.secondary },
  // Lighter than the usual gray, which is hard to see over a photo.
  mutedOnPhoto: { color: "#E5E7EB" },
  distance: {
    fontFamily: Typography.family.tertiary.regular,
    fontSize: 60,
    lineHeight: 70,
    color: Colors.text.primary,
    marginTop: 8,
  },
  unit: { fontFamily: Typography.family.primary.semibold, fontSize: 10, letterSpacing: 4 },
  stats: { flexDirection: "row", alignSelf: "stretch", justifyContent: "center", marginTop: 22 },
  stat: { width: 96, alignItems: "center" },
  statValue: { fontFamily: Typography.family.secondary.bold, fontSize: 17, color: Colors.text.primary },
  statLabel: { fontFamily: Typography.family.primary.semibold, fontSize: 8, letterSpacing: 1, marginTop: 2 },
  target: { color: Colors.accent.primary },
  logo: { height: 18, width: 18 * LOGO_RATIO, marginTop: 20 },
  handle: { fontFamily: Typography.family.secondary.medium, fontSize: 10, marginTop: 5 },
});
