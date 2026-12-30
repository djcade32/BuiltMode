import RecapDayGrid from "@/components/recap/RecapDayGrid";
import { ThemedText } from "@/components/themed-text";
import ThemedButton from "@/components/ui/ThemedButton";
import { Colors, Typography } from "@/constants/theme";
import { getStagger, useCountUp, useDelayedTap, useEntrance } from "@/hooks/useRecapMotion";
import { chunkArray } from "@/lib/utils/chunk";
import {
  formatMonth,
  formatRecapDate,
  formatRecapDuration,
  formatStreakDates,
  formatTrainingTime,
  formatWeekday,
  getCountedWeeks,
  getGainDisplay,
  getStreakWeeks,
  getWeeksMet,
  pluralize,
  type RecapSlide,
} from "@/lib/utils/yearRecap";
import type { RecapGain, RecapWeek, YearRecap } from "@builtmode/shared/schemas/yearRecap";
import * as Haptics from "expo-haptics";
import { useEffect, type ReactNode } from "react";
import { Image, StyleSheet, View } from "react-native";
import Animated, { useAnimatedProps, useAnimatedStyle, useReducedMotion } from "react-native-reanimated";
import Svg, { Line, Path, type LineProps } from "react-native-svg";

const AnimatedLine = Animated.createAnimatedComponent(Line);

const WEEKS_PER_ROW = 13;
/** Rows the Comebacks screen has room for. */
const MAX_COMEBACKS = 5;
/** Longer gaps show this many missed weeks and give the full count in words. */
const MAX_MISSED_BLOCKS = 3;
/** The session bars stop being readable past this many. */
const MAX_SESSION_BARS = 80;
const DAY_MS = 24 * 60 * 60 * 1000;

type SlideProps = { recap: YearRecap };

/** Fades its children in as they move up into place. */
const FadeUp = ({ delay, children }: { delay: number; children: ReactNode }) => {
  const progress = useEntrance(delay, 400);
  const entrance = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ translateY: (1 - progress.value) * 14 }],
  }));
  return <Animated.View style={entrance}>{children}</Animated.View>;
};

/** A line that draws itself from its first point to its second. `length` is the distance between them. */
const DrawnLine = ({ length, delay, ...line }: LineProps & { length: number; delay: number }) => {
  const progress = useEntrance(delay, 450);
  const animatedProps = useAnimatedProps(() => ({ strokeDashoffset: length * (1 - progress.value) }));
  return <AnimatedLine {...line} strokeDasharray={[length, length]} animatedProps={animatedProps} />;
};

const Headline = ({ size = 32, gold, children }: { size?: number; gold?: boolean; children: ReactNode }) => (
  <ThemedText
    accessibilityRole="header"
    style={[styles.display, { fontSize: size, lineHeight: size * 1.12 }, gold && { color: Colors.accent.primary }]}
  >
    {children}
  </ThemedText>
);

// Some devices can't vibrate, which is fine.
const tap = (style: Haptics.ImpactFeedbackStyle) => void Haptics.impactAsync(style).catch(() => undefined);

type BigNumberProps = {
  value: number;
  size: number;
  /** Set to false on a screen whose haptic belongs to something else. */
  tapOnLanding?: boolean;
};

/** The line is as tall as iOS needs to draw the digits, so the margins take the extra space back. */
const BigNumber = ({ value, size, tapOnLanding = true }: BigNumberProps) => {
  const count = useCountUp(value);
  const reduceMotion = useReducedMotion();
  const shouldTap = tapOnLanding && !reduceMotion && value > 0 && count === value;
  useEffect(() => {
    if (shouldTap) tap(Haptics.ImpactFeedbackStyle.Light);
  }, [shouldTap]);

  const textStyle = [styles.display, { fontSize: size, lineHeight: size * 1.1, letterSpacing: size * -0.035 }];
  return (
    <View style={{ marginVertical: size * -0.1 }} accessible accessibilityLabel={String(value)}>
      {/* The hidden final number holds the space, so nothing beside it moves during the count. */}
      <ThemedText style={[textStyle, styles.hidden]} numberOfLines={1}>{value.toLocaleString("en-US")}</ThemedText>
      <ThemedText style={[textStyle, styles.counting, { right: -size }]} numberOfLines={1}>
        {count.toLocaleString("en-US")}
      </ThemedText>
    </View>
  );
};

const Body = ({ children }: { children: ReactNode }) => <ThemedText style={styles.body}>{children}</ThemedText>;
const Strong = ({ children }: { children: ReactNode }) => <ThemedText style={styles.strong}>{children}</ThemedText>;
const Spacer = () => <View style={styles.spacer} />;

export type RecapStat = { label: string; value: string; note?: string };

/** Stats in two columns. */
export const RecapStats = ({ stats }: { stats: RecapStat[] }) => (
  <View style={styles.stats}>
    {stats.map(({ label, value, note }) => (
      <View key={label} style={styles.stat}>
        <ThemedText style={styles.small}>{label}</ThemedText>
        <ThemedText style={styles.statValue} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>{value}</ThemedText>
        {note ? <ThemedText style={styles.small}>{note}</ThemedText> : null}
      </View>
    ))}
  </View>
);

type WeekBlockProps = {
  result: RecapWeek["result"];
  height: number;
  width?: number;
  /** When to appear, in milliseconds. Left out for a block that is there from the start. */
  delay?: number;
};

export const WeekBlock = ({ result, height, width, delay }: WeekBlockProps) => {
  const progress = useEntrance(delay, 250);
  const entrance = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ scale: 0.6 + progress.value * 0.4 }],
  }));
  return <Animated.View style={[width ? { width } : styles.fill, { height }, styles.week, styles[result], entrance]} />;
};

/** The gold slashes from the share cards, large. They sit in the top right, clear of the text below. */
export const RecapSlashes = () => (
  <Svg style={styles.slashes} viewBox="0 0 390 420" preserveAspectRatio="xMaxYMin meet" pointerEvents="none">
    {["#C6A34A", "#8F773A", "#5B4E2C", "#352F20"].map((color, index) => (
      <DrawnLine
        key={color}
        x1={543 + index * 62}
        y1={-160}
        x2={243 + index * 62}
        y2={360}
        stroke={color}
        strokeWidth={26}
        length={Math.hypot(300, 520)}
        delay={index * 90}
      />
    ))}
  </Svg>
);

const CoverSlide = ({ recap }: SlideProps) => (
  <>
    <View style={styles.artSpace} />
    <FadeUp delay={300}>
      <Headline size={35}>{"YOU SAID YOU\nWOULD. HERE’S\nWHAT YOU DID."}</Headline>
    </FadeUp>
    <View style={styles.gap} />
    <FadeUp delay={500}>
      <Body>Your year on BuiltMode, from your first official week on {formatRecapDate(recap.startDateKey)}.</Body>
      <Image source={require("@/assets/images/full_logo.png")} style={styles.logo} resizeMode="contain" accessibilityLabel="BuiltMode" />
    </FadeUp>
  </>
);

const WeekKey = ({ result, label }: { result: RecapWeek["result"]; label: string }) => (
  <View style={styles.key}>
    <WeekBlock result={result} height={18} width={12} />
    <ThemedText style={styles.keyText}>{label}</ThemedText>
  </View>
);

const StandardSlide = ({ recap: { weeks, weeklyTargetDays } }: SlideProps) => {
  const counted = getCountedWeeks(weeks).length;
  const met = getWeeksMet(weeks);
  const deloads = weeks.length - counted;
  return (
    <>
      <Headline>{met * 2 >= counted ? "YOU KEPT YOUR\nSTANDARD" : "YOUR\nSTANDARD"}</Headline>
      <View style={styles.standard}>
        <BigNumber value={met} size={160} />
        <Headline size={52} gold>/{counted}</Headline>
      </View>
      <Body>
        {met === 1 ? "week" : "weeks"} on target.
        {weeklyTargetDays ? ` Your standard was ${weeklyTargetDays} days a week.` : ""}
      </Body>
      <Spacer />
      <View style={styles.weekGrid}>
        {chunkArray(weeks, WEEKS_PER_ROW).map((row, rowIndex) => (
          <View key={row[0].weekId} style={styles.weekRow}>
            {row.map(({ weekId, result }, index) => (
              <WeekBlock
                key={weekId}
                result={result}
                height={38}
                delay={getStagger(rowIndex * WEEKS_PER_ROW + index, weeks.length, 25)}
              />
            ))}
            {/* Keeps the last row's blocks the same width as the others. */}
            {Array.from({ length: WEEKS_PER_ROW - row.length }, (_, index) => <View key={index} style={styles.fill} />)}
          </View>
        ))}
      </View>
      <View style={styles.keys}>
        <WeekKey result="met" label={`${met} hit`} />
        {counted > met ? <WeekKey result="missed" label={`${counted - met} missed`} /> : null}
        {deloads > 0 ? <WeekKey result="deload" label={`${deloads} deload`} /> : null}
      </View>
    </>
  );
};

const ActiveDaysSlide = ({ recap }: SlideProps) => {
  const { activeDateKeys, topWeekday, strongestMonth, workouts } = recap;
  const weekday = formatWeekday(topWeekday.weekday);
  return (
    <>
      <BigNumber value={activeDateKeys.length} size={132} />
      <View style={styles.gap} />
      <Headline>{activeDateKeys.length === 1 ? "DAY YOU\nSHOWED UP" : "DAYS YOU\nSHOWED UP"}</Headline>
      <Spacer />
      <RecapDayGrid recap={recap} rowHeight={17} highlightMonth={strongestMonth.month} animated />
      <View style={styles.gap} />
      <RecapStats stats={[
        { label: "Workouts", value: workouts.toLocaleString("en-US") },
        { label: "Your day", value: weekday, note: pluralize(topWeekday.days, weekday) },
      ]} />
    </>
  );
};

const STREAK_ART = { width: 390, height: 360 };
const STREAK_STEP_MS = 50;
/** How long a streak line takes to cross the screen. The rest of its animation is past the edge. */
const LINE_CROSSES_MS = 150;

/** One line per week in the streak, first week at the bottom. */
const StreakLines = ({ weeks }: { weeks: RecapWeek[] }) => {
  const spacing = Math.min(18, 270 / weeks.length);
  const lastDelay = getStagger(weeks.length - 1, weeks.length, STREAK_STEP_MS);
  const reduceMotion = useReducedMotion();
  // A firmer tap than the others, as the last line completes the streak.
  useEffect(() => {
    if (reduceMotion) return;
    const timer = setTimeout(() => tap(Haptics.ImpactFeedbackStyle.Medium), lastDelay + LINE_CROSSES_MS);
    return () => clearTimeout(timer);
  }, [lastDelay, reduceMotion]);

  const bottom = (STREAK_ART.height + 90 + spacing * (weeks.length - 1)) / 2;
  return (
    <View style={styles.streakArt}>
      <Svg style={StyleSheet.absoluteFill} viewBox={`0 0 ${STREAK_ART.width} ${STREAK_ART.height}`} preserveAspectRatio="xMidYMid meet">
        {weeks.map(({ weekId, result }, index) => (
          <DrawnLine
            key={weekId}
            // Long enough to reach the edges of the screen when the art is scaled down.
            x1={-STREAK_ART.width}
            y1={bottom + 90 - index * spacing}
            x2={STREAK_ART.width * 2}
            y2={bottom - 180 - index * spacing}
            stroke={result === "deload" ? Colors.accent.secondary : Colors.accent.primary}
            strokeWidth={spacing * 0.45}
            length={Math.hypot(STREAK_ART.width * 3, 270)}
            delay={getStagger(index, weeks.length, STREAK_STEP_MS)}
          />
        ))}
      </Svg>
    </View>
  );
};

const StreakSlide = ({ recap }: SlideProps) => {
  const { bestStreak, strongestMonth } = recap;
  if (!bestStreak) return null;
  const weeks = getStreakWeeks(recap);
  const deloads = weeks.filter((week) => week.result === "deload").length;
  return (
    <>
      <View style={styles.numberRow}>
        <BigNumber value={bestStreak.weeks} size={108} tapOnLanding={false} />
        <Headline size={28}>{"WEEKS\nSTRAIGHT"}</Headline>
      </View>
      <StreakLines weeks={weeks} />
      <Body>
        <Strong>{formatStreakDates(bestStreak)}.</Strong>
        {deloads === 1 ? " The blue line is your deload week. Recovery didn’t break the streak." : null}
        {deloads > 1 ? " The blue lines are your deload weeks. Recovery didn’t break the streak." : null}
      </Body>
      <View style={styles.gap} />
      <Body>
        Strongest month: <Strong>{formatMonth(strongestMonth.month)}, {pluralize(strongestMonth.days, "day")}</Strong>
      </Body>
    </>
  );
};

/** The missed weeks appear first, then the week back lands beside them with a light tap. */
const ComebackWeeks = ({ missedWeeks, delay }: { missedWeeks: number; delay: number }) => {
  const landsAt = delay + 200;
  useDelayedTap(landsAt);
  return (
    <View style={styles.comebackWeeks}>
      {Array.from({ length: Math.min(missedWeeks, MAX_MISSED_BLOCKS) }, (_, index) => (
        <WeekBlock key={index} result="missed" height={32} width={20} delay={delay} />
      ))}
      <WeekBlock result="met" height={32} width={20} delay={landsAt} />
    </View>
  );
};

const ComebacksSlide = ({ recap: { weeks, slips, comebacks } }: SlideProps) => {
  if (slips === 0) {
    return (
      <>
        <View style={styles.artSpace} />
        <FadeUp delay={300}>
          <Headline size={52}>{"YOU\nNEVER\nMISSED."}</Headline>
        </FadeUp>
        <View style={styles.gap} />
        <FadeUp delay={500}>
          <Body>{pluralize(getWeeksMet(weeks), "week")} with a target. You hit every one.</Body>
        </FadeUp>
      </>
    );
  }
  const shown = comebacks.slice(-MAX_COMEBACKS);
  const hidden = comebacks.length - shown.length;
  const times = (count: number) => (count === 1 ? "ONCE" : `${count} TIMES`);
  return (
    <>
      <Headline size={34}>{`YOU SLIPPED\n${times(slips)}.`}</Headline>
      <Headline size={34} gold>{`YOU CAME\nBACK ${times(comebacks.length)}.`}</Headline>
      <View style={styles.gap} />
      <Body>
        {comebacks.length === slips
          ? "Every time you missed your standard, you got back to it."
          : "Your next comeback starts with one week on target."}
      </Body>
      <Spacer />
      {hidden > 0 ? <ThemedText style={styles.small}>Your last {MAX_COMEBACKS} comebacks</ThemedText> : null}
      {shown.map(({ missedWeeks, backWeekId }, index) => (
        <View key={backWeekId} style={styles.comeback} accessible
          accessibilityLabel={`Missed ${pluralize(missedWeeks, "week")}, back on target the week of ${formatRecapDate(backWeekId)}`}>
          <ComebackWeeks missedWeeks={missedWeeks} delay={index * 180} />
          <View style={styles.fill}>
            <ThemedText style={styles.comebackTitle}>Back on target</ThemedText>
            <ThemedText style={styles.small}>
              Week of {formatRecapDate(backWeekId)}{missedWeeks > MAX_MISSED_BLOCKS ? `, after ${missedWeeks} weeks` : ""}
            </ThemedText>
          </View>
        </View>
      ))}
    </>
  );
};

/** Rises from the bottom of the row. */
const SessionBar = ({ delay }: { delay: number }) => {
  const progress = useEntrance(delay, 350);
  const entrance = useAnimatedStyle(() => ({ transform: [{ scaleY: progress.value }] }));
  return <Animated.View style={[styles.sessionBar, entrance]} />;
};

const TrainingSlide = ({ recap: { topExercise, trainingSeconds, sets, exercises, longestWorkout } }: SlideProps) => {
  if (!topExercise) return null;
  const { name, sessions } = topExercise;
  const bars = Math.min(sessions, MAX_SESSION_BARS);
  return (
    <>
      <Body>Your most-performed exercise</Body>
      <ThemedText style={styles.exerciseName} numberOfLines={3} adjustsFontSizeToFit minimumFontScale={0.5}>
        {name.toUpperCase()}
      </ThemedText>
      <ThemedText style={styles.sessions}>{pluralize(sessions, "session")}</ThemedText>
      <View style={styles.sessionBars}>
        {Array.from({ length: bars }, (_, index) => <SessionBar key={index} delay={getStagger(index, bars, 25)} />)}
      </View>
      <Spacer />
      <RecapStats stats={[
        ...(trainingSeconds > 0 ? [{ label: "Time training", value: formatTrainingTime(trainingSeconds) }] : []),
        { label: "Sets completed", value: sets.toLocaleString("en-US") },
        { label: "Different exercises", value: String(exercises) },
        ...(longestWorkout ? [{
          label: "Longest workout",
          value: formatRecapDuration(longestWorkout.seconds),
          note: formatRecapDate(longestWorkout.dateKey),
        }] : []),
      ]} />
    </>
  );
};

const GAIN_ART = { width: 390, height: 250, top: 70, bottom: 185 };

/** Covers the chart, then slides away to the right so the line appears to climb. */
const ChartCurtain = () => {
  const progress = useEntrance(100, 900);
  const entrance = useAnimatedStyle(() => ({ transform: [{ scaleX: 1 - progress.value }] }));
  return <Animated.View style={[styles.curtain, entrance]} />;
};

/** Climbs one step per PR, from the first of the year to the last. */
const GainChart = ({ year, gain }: { year: number; gain: RecapGain }) => {
  const { points } = getGainDisplay(gain);
  const first = points[0];
  const last = points[points.length - 1];
  const start = Date.parse(first.dateKey);
  const days = Math.max(1, (Date.parse(`${year}-12-31`) - start) / DAY_MS);
  const range = last.value - first.value || 1;
  const x = (dateKey: string) => ((Date.parse(dateKey) - start) / DAY_MS / days) * GAIN_ART.width;
  const y = (value: number) => GAIN_ART.bottom - ((value - first.value) / range) * (GAIN_ART.bottom - GAIN_ART.top);
  const line = `M0 ${y(first.value)}${points.slice(1).map((point) => ` H${x(point.dateKey)} V${y(point.value)}`).join("")} H${GAIN_ART.width}`;
  return (
    <View style={styles.gainArt} accessible accessibilityRole="image"
      accessibilityLabel={`From ${first.label} on ${formatRecapDate(first.dateKey)} to ${last.label} on ${formatRecapDate(last.dateKey)}`}>
      <Svg style={StyleSheet.absoluteFill} viewBox={`0 0 ${GAIN_ART.width} ${GAIN_ART.height}`} preserveAspectRatio="none">
        <Path d={`${line} V${GAIN_ART.height} H0 Z`} fill="#2A2416" />
        <Path d={line} fill="none" stroke={Colors.accent.primary} strokeWidth={4} />
      </Svg>
      <ChartCurtain />
      <View style={styles.gainStart}>
        <ThemedText style={styles.gainValue}>{first.label}</ThemedText>
        <ThemedText style={styles.small}>{formatRecapDate(first.dateKey)}</ThemedText>
      </View>
      <View style={styles.gainEnd}>
        <FadeUp delay={600}>
          <ThemedText style={[styles.gainValue, styles.gainEndText]}>{last.label}</ThemedText>
          <ThemedText style={[styles.small, { textAlign: "right" }]}>{formatRecapDate(last.dateKey)}</ThemedText>
        </FadeUp>
      </View>
    </View>
  );
};

const RecordsSlide = ({ recap: { year, recordCount, biggestGain } }: SlideProps) => (
  <>
    <View style={styles.numberRow}>
      <BigNumber value={recordCount} size={108} />
      <Headline size={25}>{recordCount === 1 ? "PERSONAL\nRECORD" : "PERSONAL\nRECORDS"}</Headline>
    </View>
    {biggestGain ? (
      <>
        <View style={styles.gap} />
        <Body>Your biggest gain</Body>
        <ThemedText style={styles.gainTitle}>{getGainDisplay(biggestGain).title}</ThemedText>
        <Spacer />
        <GainChart year={year} gain={biggestGain} />
      </>
    ) : (
      <>
        <Spacer />
        <Body>Every one of them beat a mark you had already set.</Body>
      </>
    )}
  </>
);

type ClosingProps = SlideProps & { onShare: () => void; onDone: () => void };

const ClosingSlide = ({ recap: { year, activeDateKeys, endingStreak }, onShare, onDone }: ClosingProps) => (
  <>
    <View style={styles.artSpace} />
    <FadeUp delay={300}>
      <Headline size={50}>{`BUILT\n${pluralize(activeDateKeys.length, "DAY", "DAYS")}\nIN ${year}.`}</Headline>
    </FadeUp>
    <View style={styles.gap} />
    <FadeUp delay={700}>
      <Body>
        {endingStreak > 0
          ? `You start ${year + 1} on a ${endingStreak}-week streak.`
          : `Every day counted. ${year + 1} starts now.`}
      </Body>
    </FadeUp>
    <View style={styles.actions}>
      <ThemedButton title="SHARE MY YEAR" onPress={onShare} />
      <ThemedButton title="DONE" onPress={onDone} style={styles.secondaryButton} textStyle={{ color: Colors.text.primary }} />
    </View>
  </>
);

/** The contents of one story screen. */
export default function RecapSlideContent({ slide, ...props }: ClosingProps & { slide: RecapSlide }) {
  switch (slide) {
    case "cover": return <CoverSlide {...props} />;
    case "standard": return <StandardSlide {...props} />;
    case "activeDays": return <ActiveDaysSlide {...props} />;
    case "streak": return <StreakSlide {...props} />;
    case "comebacks": return <ComebacksSlide {...props} />;
    case "training": return <TrainingSlide {...props} />;
    case "records": return <RecordsSlide {...props} />;
    case "closing": return <ClosingSlide {...props} />;
  }
}

/** Screens that open with the slashes behind their text. */
export const hasSlashes = (slide: RecapSlide, recap: YearRecap) =>
  slide === "cover" || slide === "closing" || (slide === "comebacks" && recap.slips === 0);

const styles = StyleSheet.create({
  display: { fontFamily: Typography.family.tertiary.regular, letterSpacing: -0.5, color: Colors.text.primary },
  hidden: { opacity: 0 },
  // The extra room on the right (set by BigNumber) is for numbers that are wider than the final one.
  counting: { position: "absolute", top: 0, left: 0 },
  body: { fontSize: 16, lineHeight: 24, color: Colors.gray },
  strong: { fontSize: 16, lineHeight: 24, fontFamily: Typography.family.primary.bold, color: Colors.text.primary },
  small: { fontSize: 13, lineHeight: 18, color: Colors.gray },
  spacer: { flex: 1, minHeight: 24 },
  gap: { height: 16 },
  fill: { flex: 1 },
  // Pushes the text below the slashes, and shrinks to nothing on a small phone.
  artSpace: { flex: 1, minHeight: 120 },
  slashes: { position: "absolute", top: 0, left: 0, right: 0, height: "50%" },
  logo: { width: 142, height: 24, marginTop: 24, marginBottom: 12 },

  stats: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between" },
  stat: { width: "46%", borderTopWidth: 1, borderTopColor: Colors.inputBorder, paddingTop: 12, paddingBottom: 14 },
  statValue: { fontFamily: Typography.family.secondary.bold, fontSize: 22, lineHeight: 30 },

  week: { borderRadius: 3 },
  met: { backgroundColor: Colors.accent.primary },
  missed: { borderWidth: 1.5, borderColor: Colors.icon },
  deload: { backgroundColor: Colors.accent.secondary },
  standard: { flexDirection: "row", alignItems: "flex-end", gap: 4, marginTop: 20, marginBottom: 12, marginLeft: -6 },
  weekGrid: { gap: 6 },
  weekRow: { flexDirection: "row", gap: 6 },
  keys: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", gap: 8, marginTop: 20 },
  key: { flexDirection: "row", alignItems: "center", gap: 10 },
  keyText: { fontSize: 15 },

  numberRow: { flexDirection: "row", alignItems: "flex-end", gap: 12 },
  // Runs to the screen's edges, past the content's side padding.
  streakArt: { flex: 1, minHeight: 220, marginHorizontal: -32, marginVertical: 20, overflow: "hidden" },

  comeback: {
    flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 11,
    borderTopWidth: 1, borderTopColor: Colors.inputBorder,
  },
  comebackWeeks: { flexDirection: "row", justifyContent: "flex-end", gap: 6, width: 98 },
  comebackTitle: { fontFamily: Typography.family.primary.semibold, fontSize: 16 },

  exerciseName: { fontFamily: Typography.family.tertiary.regular, fontSize: 52, lineHeight: 58, letterSpacing: -1, marginTop: 8 },
  sessions: { fontFamily: Typography.family.secondary.bold, fontSize: 22, color: Colors.accent.primary, marginTop: 12 },
  sessionBars: { flexDirection: "row", gap: 3, height: 88, marginTop: 24 },
  sessionBar: { flex: 1, maxWidth: 14, borderRadius: 1.5, backgroundColor: Colors.accent.primary, transformOrigin: "bottom" },

  gainTitle: { fontFamily: Typography.family.primary.bold, fontSize: 22, lineHeight: 28, marginTop: 4 },
  gainArt: { height: GAIN_ART.height, marginHorizontal: -32 },
  gainValue: { fontFamily: Typography.family.secondary.bold, fontSize: 20 },
  curtain: { ...StyleSheet.absoluteFill, backgroundColor: Colors.background.primary, transformOrigin: "right" },
  gainStart: { position: "absolute", left: 32, bottom: 12 },
  gainEnd: { position: "absolute", right: 32, top: 6 },
  gainEndText: { fontSize: 26, textAlign: "right" },

  actions: { gap: 12, marginTop: 36 },
  secondaryButton: { backgroundColor: Colors.background.secondary, borderWidth: 1, borderColor: Colors.inputBorder },
});
