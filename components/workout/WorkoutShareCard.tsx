import { Colors, Typography } from "@/constants/theme";
import type { ShareCardWeek, WorkoutShareCardData } from "@/lib/utils/buildWorkoutShareCard";
import { forwardRef, useRef } from "react";
import { Image, StyleSheet, Text, TextProps, TextStyle, View } from "react-native";
import Svg, { Defs, Line, LinearGradient, RadialGradient, Rect, Stop } from "react-native-svg";

/** Logical size; the share sheet captures it at 1080 × 1350 (4:5). */
export const SHARE_CARD_WIDTH = 360;
export const SHARE_CARD_HEIGHT = 450;
/** The corners outside this radius are transparent in the exported PNG. */
export const SHARE_CARD_RADIUS = 20;

const logo = require("@/assets/images/full_logo.png");
const LOGO_RATIO = 5270 / 893;
const SIDE = 32;

/** Card text ignores the phone's text size so every exported image has the same layout. */
export const CardText = (props: TextProps) => <Text allowFontScaling={false} {...props} />;

/** The logo and @handle at the bottom of every share image. */
export const ShareCardFooter = ({
  handle,
  handleStyle,
  onReady,
}: {
  handle?: string;
  handleStyle?: TextStyle | null;
  /** Called once the logo has loaded, or can't be. */
  onReady?: () => void;
}) => (
  <View style={styles.footer}>
    <Image
      source={logo}
      style={styles.logo}
      resizeMode="contain"
      onLoad={onReady}
      onError={onReady}
      accessibilityLabel="BuiltMode"
    />
    {handle ? (
      <CardText style={[styles.handle, handleStyle]} numberOfLines={1}>
        {handle}
      </CardText>
    ) : null}
  </View>
);

/** Weekly target progress and streak, just above the footer. */
export const ShareCardWeekRow = ({ week, onPhoto = false }: { week: ShareCardWeek; onPhoto?: boolean }) => {
  const mutedStyle = [styles.weekMuted, onPhoto && styles.mutedOnPhoto];
  return (
    <View style={styles.week}>
      {week.kind === "official" ? (
        <>
          <View style={styles.dots}>
            {Array.from({ length: week.targetDays }, (_, index) => (
              <View
                key={index}
                style={[styles.dot, onPhoto && styles.dotOnPhoto, index < week.activeDays && styles.dotOn]}
              />
            ))}
          </View>
          <CardText style={styles.weekText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
            {week.activeDays >= week.targetDays
              ? "TARGET MET"
              : `${week.activeDays} / ${week.targetDays} WEEKLY TARGET`}
            {week.streakWeeks > 0 ? (
              <CardText style={mutedStyle}> · {week.streakWeeks}-WK STREAK</CardText>
            ) : null}
          </CardText>
        </>
      ) : (
        <CardText style={styles.weekText}>
          PRACTICE WEEK <CardText style={mutedStyle}>· BUILDING THE HABIT</CardText>
        </CardText>
      )}
    </View>
  );
};

type Props = {
  data: WorkoutShareCardData;
  /** Puts the workout summary over this photo, and leaves out the exercise list. */
  photoUri?: string;
  /** Called once the logo and photo have loaded, so the image isn't captured without them. */
  onReady?: () => void;
};

const WorkoutShareCard = forwardRef<View, Props>(({ data, photoUri, onReady }, ref) => {
  const { week } = data;
  const loaded = useRef({ logo: false, photo: !photoUri });
  const mutedOnPhoto = photoUri ? styles.mutedOnPhoto : null;
  const lineOnPhoto = photoUri ? styles.lineOnPhoto : null;

  const markLoaded = (image: "logo" | "photo") => {
    loaded.current[image] = true;
    if (loaded.current.logo && loaded.current.photo) onReady?.();
  };

  return (
    <View ref={ref} collapsable={false} style={shareCardStyles.card}>
      {photoUri ? (
        // No fade-in on Android, or the photo could be captured half transparent.
        <Image
          source={{ uri: photoUri }}
          style={StyleSheet.absoluteFill}
          resizeMode="cover"
          fadeDuration={0}
          onLoad={() => markLoaded("photo")}
          accessibilityLabel="Workout photo"
        />
      ) : null}
      <Svg style={StyleSheet.absoluteFill} width={SHARE_CARD_WIDTH} height={SHARE_CARD_HEIGHT}>
        <Defs>
          <RadialGradient id="glow" cx="100%" cy="0%" rx="110%" ry="80%" fx="100%" fy="0%">
            <Stop offset="0" stopColor="#2A2416" />
            <Stop offset="0.4" stopColor={Colors.background.secondary} />
            <Stop offset="1" stopColor={Colors.background.primary} />
          </RadialGradient>
          <LinearGradient id="streak" x1="0" y1="1" x2="1" y2="0">
            <Stop offset="0" stopColor={Colors.accent.primary} stopOpacity="0" />
            <Stop offset="1" stopColor={Colors.accent.primary} stopOpacity="0.7" />
          </LinearGradient>
          <LinearGradient id="photoFade" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0.38" stopColor={Colors.background.primary} stopOpacity="0" />
            <Stop offset="0.62" stopColor={Colors.background.primary} stopOpacity="0.72" />
            <Stop offset="1" stopColor={Colors.background.primary} stopOpacity="0.95" />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill={photoUri ? "url(#photoFade)" : "url(#glow)"} />
        {photoUri ? null : (
          <Line
            x1={SHARE_CARD_WIDTH - 110}
            y1={110}
            x2={SHARE_CARD_WIDTH + 10}
            y2={-30}
            stroke="url(#streak)"
            strokeWidth={2}
          />
        )}
      </Svg>

      <View style={photoUri ? [styles.summaryOnPhoto, { bottom: week ? 80 : 52 }] : null}>
        <CardText style={shareCardStyles.eyebrow}>SESSION LOGGED</CardText>
        <CardText style={styles.title} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
          {data.title.toUpperCase()}
        </CardText>
        {data.dateLine ? (
          <CardText style={[styles.date, mutedOnPhoto]} numberOfLines={1}>
            {data.dateLine}
          </CardText>
        ) : null}

        <View style={[styles.stats, lineOnPhoto]}>
          {data.stats.map((stat, index) => (
            <View
              key={stat.label}
              style={[
                styles.stat,
                { flex: STAT_FLEX[stat.label] ?? 1.4 },
                index > 0 && [styles.statDivider, lineOnPhoto],
              ]}
            >
              <CardText style={[styles.statLabel, mutedOnPhoto]}>{stat.label.toUpperCase()}</CardText>
              <CardText style={styles.statValue} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
                {stat.value}
                {stat.unit ? <CardText style={[styles.statUnit, mutedOnPhoto]}> {stat.unit}</CardText> : null}
              </CardText>
            </View>
          ))}
        </View>
      </View>

      {photoUri
        ? null
        : data.rows.map((row, index) => {
            const inSuperset = !!row.supersetId;
            const prev = data.rows[index - 1];
            const next = data.rows[index + 1];
            return (
              <View
                key={row.id}
                style={[
                  styles.row,
                  inSuperset && styles.supersetRow,
                  inSuperset && prev?.supersetId !== row.supersetId && styles.supersetFirst,
                  inSuperset && next?.supersetId !== row.supersetId && styles.supersetLast,
                ]}
              >
                <CardText style={styles.setCount}>{row.setCount}×</CardText>
                <CardText style={styles.exerciseName} numberOfLines={1}>
                  {row.name}
                </CardText>
                {row.isPR ? (
                  <View style={styles.prBadge}>
                    <CardText style={styles.prText}>PR</CardText>
                  </View>
                ) : null}
              </View>
            );
          })}
      {!photoUri && data.moreCount > 0 ? (
        <CardText style={styles.more}>
          + {data.moreCount} more {data.moreCount === 1 ? "exercise" : "exercises"}
        </CardText>
      ) : null}

      {week ? <ShareCardWeekRow week={week} onPhoto={!!photoUri} /> : null}

      <ShareCardFooter handle={data.handle} handleStyle={mutedOnPhoto} onReady={() => markLoaded("logo")} />
    </View>
  );
});

WorkoutShareCard.displayName = "WorkoutShareCard";
export default WorkoutShareCard;

/** Column widths: the middle stat (e.g. "12,900 lbs") gets 1.4, time and sets stay narrow. */
const STAT_FLEX: Record<string, number> = { Time: 1, Sets: 0.8 };
/** Shared by every share image. */
export const shareCardStyles = StyleSheet.create({
  card: {
    width: SHARE_CARD_WIDTH,
    height: SHARE_CARD_HEIGHT,
    borderRadius: SHARE_CARD_RADIUS,
    overflow: "hidden",
    backgroundColor: Colors.background.primary,
    paddingHorizontal: SIDE,
    paddingTop: 36,
  },
  eyebrow: {
    fontFamily: Typography.family.primary.semibold,
    fontSize: 9,
    letterSpacing: 2,
    color: Colors.accent.primary,
  },
});

const styles = StyleSheet.create({
  summaryOnPhoto: { position: "absolute", left: SIDE, right: SIDE },
  // Lighter than the usual gray and borders, which are hard to see over a photo.
  mutedOnPhoto: { color: "#C9CDD3" },
  lineOnPhoto: { borderColor: "rgba(255,255,255,0.18)", borderLeftColor: "rgba(255,255,255,0.18)" },
  dotOnPhoto: { backgroundColor: "rgba(255,255,255,0.28)" },
  title: {
    fontFamily: Typography.family.tertiary.regular,
    fontSize: 24,
    lineHeight: 30,
    color: Colors.text.primary,
    marginTop: 4,
  },
  date: { fontFamily: Typography.family.primary.medium, fontSize: 10, color: Colors.text.secondary, marginTop: 2 },
  stats: {
    flexDirection: "row",
    marginTop: 16,
    marginBottom: 12,
    paddingVertical: 11,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: Colors.inputBorder,
  },
  stat: { paddingRight: 8 },
  statDivider: { borderLeftWidth: 1, borderLeftColor: Colors.inputBorder, paddingLeft: 11 },
  statLabel: {
    fontFamily: Typography.family.primary.semibold,
    fontSize: 8,
    letterSpacing: 1.3,
    color: Colors.text.secondary,
  },
  statValue: {
    fontFamily: Typography.family.secondary.bold,
    fontSize: 18,
    color: Colors.text.primary,
    marginTop: 3,
  },
  statUnit: { fontFamily: Typography.family.secondary.medium, fontSize: 10, color: Colors.text.secondary },
  row: { flexDirection: "row", alignItems: "center", height: 25 },
  supersetRow: { borderLeftWidth: 2, borderLeftColor: "rgba(198,163,74,0.35)", marginLeft: -8, paddingLeft: 6 },
  supersetFirst: { marginTop: 3 },
  supersetLast: { marginBottom: 3 },
  setCount: {
    width: 30,
    fontFamily: Typography.family.secondary.bold,
    fontSize: 12,
    color: Colors.accent.primary,
  },
  exerciseName: {
    flex: 1,
    fontFamily: Typography.family.primary.medium,
    fontSize: 13,
    color: Colors.text.primary,
  },
  prBadge: {
    marginLeft: 8,
    backgroundColor: Colors.accent.primary,
    borderRadius: 3,
    paddingHorizontal: 4,
    paddingVertical: 1,
  },
  prText: {
    fontFamily: Typography.family.primary.bold,
    fontSize: 8,
    letterSpacing: 1,
    color: Colors.background.primary,
  },
  more: { fontFamily: Typography.family.primary.medium, fontSize: 11, color: Colors.text.secondary, marginTop: 6 },
  week: {
    position: "absolute",
    left: SIDE,
    right: SIDE,
    bottom: 76,
    flexDirection: "row",
    alignItems: "center",
    gap: 11,
  },
  dots: { flexDirection: "row", gap: 5 },
  dot: { width: 16, height: 5, borderRadius: 3, backgroundColor: Colors.inputBorder },
  dotOn: { backgroundColor: Colors.accent.primary },
  weekText: {
    flexShrink: 1,
    fontFamily: Typography.family.primary.semibold,
    fontSize: 9,
    letterSpacing: 0.9,
    color: Colors.text.primary,
  },
  weekMuted: { color: Colors.text.secondary },
  footer: {
    position: "absolute",
    left: SIDE,
    right: SIDE,
    bottom: 30,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-end",
    gap: 12,
  },
  logo: { height: 22, width: 22 * LOGO_RATIO },
  handle: {
    flexShrink: 1,
    fontFamily: Typography.family.secondary.medium,
    fontSize: 11,
    color: Colors.text.secondary,
  },
});
