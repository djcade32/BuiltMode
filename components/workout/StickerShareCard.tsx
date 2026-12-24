import { forwardRef } from "react";
import { Image, StyleSheet, View } from "react-native";
import { Colors, Typography } from "@/constants/theme";
import type { ShareCardStat, ShareCardWeek, WorkoutShareCardData } from "@/lib/utils/buildWorkoutShareCard";
import { CardText, SHARE_CARD_WIDTH } from "@/components/workout/WorkoutShareCard";

/** Same width as the other cards, so it exports at 1080 wide, but only as tall as its content. */
export const STICKER_CARD_HEIGHT = 280;

const logo = require("@/assets/images/full_logo.png");
const LOGO_RATIO = 5270 / 893;
/** Lighter than the usual gray, which is hard to see over a photo. */
const MUTED = "#E5E7EB";

/** "52 min · 18,180 lbs · 16 sets": a stat with no unit uses its label, e.g. "16 sets". */
export const formatStickerStats = (stats: ShareCardStat[]) =>
  stats.map((stat) => `${stat.value} ${stat.unit ?? stat.label.toLowerCase()}`).join(" · ");

/** The big weekly progress at the top: how many days this week, out of the target. */
const WeekProgress = ({ week }: { week: ShareCardWeek }) => {
  if (week.kind === "practice") {
    return (
      <>
        <CardText style={styles.label}>PRACTICE WEEK</CardText>
        <CardText style={styles.practice}>BUILDING THE HABIT</CardText>
      </>
    );
  }

  const targetMet = week.activeDays >= week.targetDays;
  return (
    <>
      <CardText style={styles.label}>{targetMet ? "TARGET MET" : "WEEKLY TARGET"}</CardText>
      <CardText style={styles.count}>
        {week.activeDays}
        <CardText style={styles.countTarget}>/{week.targetDays}</CardText>
      </CardText>
      <View style={styles.dots}>
        {Array.from({ length: week.targetDays }, (_, index) => (
          <View key={index} style={[styles.dot, index < week.activeDays && styles.dotOn]} />
        ))}
      </View>
      {week.streakWeeks > 0 ? <CardText style={styles.streak}>{week.streakWeeks}-WEEK STREAK</CardText> : null}
    </>
  );
};

type Props = {
  data: WorkoutShareCardData;
  /** Called once the logo has loaded, so the image isn't captured without it. */
  onReady?: () => void;
};

/**
 * A see-through workout sticker that leads with the week, not the weights: showing up is what
 * BuiltMode celebrates. Users can place the exported PNG over their own photo, for example in an
 * Instagram Story.
 */
const StickerShareCard = forwardRef<View, Props>(({ data, onReady }, ref) => (
  <View ref={ref} collapsable={false} style={styles.card}>
    {data.week ? <WeekProgress week={data.week} /> : null}
    <CardText style={styles.title} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
      {data.title.toUpperCase()}
    </CardText>
    {data.stats.length > 0 ? (
      <CardText style={styles.stats} numberOfLines={1}>
        {formatStickerStats(data.stats)}
      </CardText>
    ) : null}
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
    {/* Under the logo, like a signature: the logo stays the anchor. */}
    {data.handle ? (
      <CardText style={styles.handle} numberOfLines={1}>
        {data.handle}
      </CardText>
    ) : null}
  </View>
));

StickerShareCard.displayName = "StickerShareCard";
export default StickerShareCard;

const shadow = {
  textShadowColor: "rgba(0,0,0,0.6)",
  textShadowOffset: { width: 0, height: 1 },
  textShadowRadius: 6,
};

const styles = StyleSheet.create({
  // No background color or rounded corners, so the exported PNG is see-through around the content.
  card: {
    width: SHARE_CARD_WIDTH,
    height: STICKER_CARD_HEIGHT,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 32,
    backgroundColor: "transparent",
  },
  label: {
    ...shadow,
    fontFamily: Typography.family.primary.semibold,
    fontSize: 10,
    letterSpacing: 3,
    color: MUTED,
  },
  count: {
    ...shadow,
    fontFamily: Typography.family.tertiary.regular,
    fontSize: 60,
    lineHeight: 70,
    color: Colors.text.primary,
  },
  countTarget: { color: Colors.accent.primary },
  practice: {
    ...shadow,
    fontFamily: Typography.family.tertiary.regular,
    fontSize: 22,
    lineHeight: 30,
    color: Colors.text.primary,
    marginTop: 4,
  },
  dots: { flexDirection: "row", gap: 6, marginTop: 2 },
  dot: { width: 22, height: 6, borderRadius: 3, backgroundColor: "rgba(255,255,255,0.35)" },
  dotOn: { backgroundColor: Colors.accent.primary },
  streak: {
    ...shadow,
    fontFamily: Typography.family.primary.semibold,
    fontSize: 9,
    letterSpacing: 2,
    color: Colors.accent.primary,
    marginTop: 8,
  },
  title: {
    ...shadow,
    fontFamily: Typography.family.primary.bold,
    fontSize: 16,
    letterSpacing: 1.5,
    color: Colors.text.primary,
    marginTop: 18,
  },
  stats: {
    ...shadow,
    fontFamily: Typography.family.secondary.medium,
    fontSize: 12,
    color: MUTED,
    marginTop: 4,
  },
  logo: { height: 18, width: 18 * LOGO_RATIO, marginTop: 16 },
  handle: {
    ...shadow,
    fontFamily: Typography.family.secondary.medium,
    fontSize: 10,
    color: MUTED,
    marginTop: 5,
  },
});
