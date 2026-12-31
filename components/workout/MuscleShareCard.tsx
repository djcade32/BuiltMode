import BodyMap from "@/components/workout/BodyMap";
import MuscleBars from "@/components/workout/MuscleBars";
import MuscleRadar from "@/components/workout/MuscleRadar";
import {
  CardText,
  SHARE_CARD_HEIGHT,
  SHARE_CARD_WIDTH,
  ShareCardFooter,
  shareCardStyles,
  ShareCardWeekRow,
} from "@/components/workout/WorkoutShareCard";
import { Colors, Typography } from "@/constants/theme";
import type { WorkoutShareCardData } from "@/lib/utils/buildWorkoutShareCard";
import { firstLetterToUpperCase } from "@/lib/utils/string";
import type { MuscleChart, WorkoutMuscles } from "@/lib/utils/workoutMuscles";
import { forwardRef } from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Defs, Line, LinearGradient, RadialGradient, Rect, Stop } from "react-native-svg";

const BODY_HEIGHT = 202;

type Props = {
  data: WorkoutShareCardData;
  muscles: WorkoutMuscles;
  chart: MuscleChart;
  /** Called once the logo has loaded, so the image isn't captured without it. */
  onReady?: () => void;
};

/** Share image of the muscles the workout trained, as a body map, bars or a radar chart. */
const MuscleShareCard = forwardRef<View, Props>(({ data, muscles, chart, onReady }, ref) => {
  const main = muscles.main.map(({ muscle }) => muscle);
  const { supporting } = muscles;
  const alsoWorked =
    supporting.length > 0 ? (
      <CardText
        style={[styles.supporting, chart === "body" && styles.centered]}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.7}
      >
        Also worked: {supporting.map(firstLetterToUpperCase).join(", ")}
      </CardText>
    ) : null;

  return (
    <View ref={ref} collapsable={false} style={shareCardStyles.card}>
      <Svg style={StyleSheet.absoluteFill} width={SHARE_CARD_WIDTH} height={SHARE_CARD_HEIGHT}>
        <Defs>
          <RadialGradient id="muscleGlow" cx="100%" cy="0%" rx="110%" ry="80%" fx="100%" fy="0%">
            <Stop offset="0" stopColor="#2A2416" />
            <Stop offset="0.4" stopColor={Colors.background.secondary} />
            <Stop offset="1" stopColor={Colors.background.primary} />
          </RadialGradient>
          <LinearGradient id="muscleStreak" x1="0" y1="1" x2="1" y2="0">
            <Stop offset="0" stopColor={Colors.accent.primary} stopOpacity="0" />
            <Stop offset="1" stopColor={Colors.accent.primary} stopOpacity="0.7" />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#muscleGlow)" />
        {/* Shorter than on the workout card, so it stays clear of the body. */}
        <Line x1={292} y1={62} x2={370} y2={-30} stroke="url(#muscleStreak)" strokeWidth={2} />
      </Svg>

      <CardText style={shareCardStyles.eyebrow}>MUSCLES TRAINED</CardText>
      <CardText style={styles.title} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
        {data.title.toUpperCase()}
      </CardText>
      {data.dateLine ? (
        <CardText style={styles.date} numberOfLines={1}>
          {data.dateLine}
        </CardText>
      ) : null}

      {chart === "body" ? (
        <>
          <View style={styles.bodies}>
            <BodyMap view="front" main={main} supporting={supporting} height={BODY_HEIGHT} />
            <BodyMap view="back" main={main} supporting={supporting} height={BODY_HEIGHT} />
          </View>
          <CardText style={styles.main} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
            {main.map(firstLetterToUpperCase).join(" · ")}
          </CardText>
          {alsoWorked}
        </>
      ) : null}
      {chart === "bars" ? (
        <View style={styles.bars}>
          <MuscleBars main={muscles.main} />
          {alsoWorked}
        </View>
      ) : null}
      {chart === "radar" ? (
        <View style={styles.radar}>
          <MuscleRadar areas={muscles.areas} />
        </View>
      ) : null}

      {data.week ? <ShareCardWeekRow week={data.week} /> : null}
      <ShareCardFooter handle={data.handle} onReady={onReady} />
    </View>
  );
});

MuscleShareCard.displayName = "MuscleShareCard";
export default MuscleShareCard;

const styles = StyleSheet.create({
  title: {
    fontFamily: Typography.family.tertiary.regular,
    fontSize: 24,
    lineHeight: 30,
    color: Colors.text.primary,
    marginTop: 4,
  },
  date: { fontFamily: Typography.family.primary.medium, fontSize: 10, color: Colors.text.secondary, marginTop: 2 },
  bodies: { flexDirection: "row", justifyContent: "center", gap: 44, marginTop: 8 },
  main: {
    fontFamily: Typography.family.primary.semibold,
    fontSize: 12,
    lineHeight: 16,
    textAlign: "center",
    color: Colors.accent.primary,
    marginTop: 8,
  },
  supporting: {
    fontFamily: Typography.family.primary.regular,
    fontSize: 10,
    lineHeight: 14,
    color: Colors.text.secondary,
    marginTop: 2,
  },
  centered: { textAlign: "center" },
  bars: { height: 252, justifyContent: "center", gap: 6, marginTop: 8 },
  radar: { alignItems: "center", marginTop: 14 },
});
