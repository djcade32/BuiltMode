import { ThemedText } from "@/components/themed-text";
import { Colors, Typography } from "@/constants/theme";
import dayjs from "@/lib/dayjs";
import { ModeScoreTrend } from "@/lib/utils/progress";
import { useState } from "react";
import { GestureResponderEvent, LayoutChangeEvent, Pressable, StyleSheet, View } from "react-native";
import Svg, { Circle, Defs, LinearGradient, Path, Stop, Text as SvgText } from "react-native-svg";

const HEIGHT = 150;
const PAD = { left: 28, right: 10, top: 10, bottom: 6 };
const GRID_VALUES = [100, 75, 50, 25, 0];
/** With more points than this, dots would crowd the line, so only the last and tapped points get one. */
const MAX_DOTS = 16;
const COLOR = Colors.accent.primary;

/** The 3–4 points that get a date under the chart: first, last and evenly spaced between. */
function getLabelIndexes(count: number): number[] {
  return [...new Set([0, Math.round((count - 1) / 3), Math.round(((count - 1) * 2) / 3), count - 1])];
}

const weekName = (weekId: string, isCurrent: boolean) =>
  isCurrent ? "This week" : `Week of ${dayjs(weekId).format("MMM D")}`;

/** Weekly Mode Score over the selected range. Tap the chart to read a week's score. */
export default function ModeScoreTrendChart({ trend }: { trend: ModeScoreTrend }) {
  const [width, setWidth] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  const { points, latest, change } = trend;

  const onLayout = (event: LayoutChangeEvent) => setWidth(Math.round(event.nativeEvent.layout.width));

  const plotWidth = width - PAD.left - PAD.right;
  const x = (index: number) => PAD.left + (points.length > 1 ? (index / (points.length - 1)) * plotWidth : 0);
  const y = (value: number) => PAD.top + (1 - value / 100) * (HEIGHT - PAD.top - PAD.bottom);

  const onPress = (event: GestureResponderEvent) => {
    if (points.length < 2 || plotWidth <= 0) return;
    const ratio = (event.nativeEvent.locationX - PAD.left) / plotWidth;
    setSelected(Math.min(points.length - 1, Math.max(0, Math.round(ratio * (points.length - 1)))));
  };

  const hasTrend = points.length >= 2;
  const last = points[points.length - 1];
  // The current week is still changing, so the segment into it is dashed.
  const solidPoints = last?.isCurrent ? points.slice(0, -1) : points;
  const solidLine = solidPoints.map((point, index) => `${index ? "L" : "M"}${x(index)},${y(point.value)}`).join("");
  const currentLine =
    last?.isCurrent && points.length >= 2
      ? `M${x(points.length - 2)},${y(points[points.length - 2].value)}L${x(points.length - 1)},${y(last.value)}`
      : "";
  const fullLine = points.map((point, index) => `${index ? "L" : "M"}${x(index)},${y(point.value)}`).join("");
  const area = `${fullLine}L${x(points.length - 1)},${HEIGHT - PAD.bottom}L${x(0)},${HEIGHT - PAD.bottom}Z`;
  const grid = GRID_VALUES.map((value) => `M${PAD.left},${y(value)}H${width - PAD.right}`).join("");
  const showAllDots = points.length <= MAX_DOTS;
  const selectedPoint = selected != null ? (points[selected] ?? null) : null;

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <View style={styles.headerText}>
          <ThemedText style={styles.title}>Mode Score</ThemedText>
          <ThemedText style={styles.subtitle}>Weekly trend</ThemedText>
        </View>
        {latest != null && (
          <View style={styles.latest}>
            <ThemedText style={styles.latestValue}>{latest}</ThemedText>
            {change != null && (
              <ThemedText style={styles.change}>
                {`${change > 0 ? "+" : ""}${change} since ${dayjs(points[0].weekId).format("MMM D")}`}
              </ThemedText>
            )}
          </View>
        )}
      </View>

      {!hasTrend ? (
        <ThemedText style={styles.empty}>Your trend appears after your second week.</ThemedText>
      ) : (
        <View onLayout={onLayout}>
          <ThemedText style={styles.detail}>
            {selectedPoint ? `${weekName(selectedPoint.weekId, selectedPoint.isCurrent)} · ${selectedPoint.value}` : " "}
          </ThemedText>
          {width > 0 && (
            <>
              <Pressable
                onPress={onPress}
                accessibilityLabel={`Mode Score trend: ${points.map((point) => `${weekName(point.weekId, point.isCurrent)}, ${point.value}`).join("; ")}`}
              >
                <Svg width={width} height={HEIGHT}>
                  <Defs>
                    <LinearGradient id="modeScoreFill" x1="0" y1="0" x2="0" y2="1">
                      <Stop offset="0" stopColor={COLOR} stopOpacity={0.25} />
                      <Stop offset="1" stopColor={COLOR} stopOpacity={0} />
                    </LinearGradient>
                  </Defs>
                  <Path d={grid} stroke={Colors.cardBorder} strokeWidth={1} fill="none" />
                  {GRID_VALUES.map((value) => (
                    <SvgText key={value} x={0} y={y(value) + 4} fontSize={10} fill={Colors.text.secondary}
                      fontFamily={Typography.family.secondary.regular}>
                      {value}
                    </SvgText>
                  ))}
                  <Path d={area} fill="url(#modeScoreFill)" />
                  <Path d={solidLine} stroke={COLOR} strokeWidth={2.5} fill="none" strokeLinejoin="round" />
                  {!!currentLine && (
                    <Path d={currentLine} stroke={COLOR} strokeWidth={2.5} strokeDasharray="4 4" fill="none" />
                  )}
                  {selected != null && selectedPoint && (
                    <Path d={`M${x(selected)},${PAD.top}V${HEIGHT - PAD.bottom}`} stroke={Colors.gray} strokeWidth={1} />
                  )}
                  {points.map((point, index) => {
                    const isLast = index === points.length - 1;
                    if (!showAllDots && !isLast && index !== selected) return null;
                    return (
                      <Circle
                        key={point.weekId}
                        cx={x(index)}
                        cy={y(point.value)}
                        r={isLast || index === selected ? 4.5 : 3}
                        // The unfinished current week is hollow; finalized weeks are filled.
                        fill={point.isCurrent ? Colors.background.secondary : COLOR}
                        stroke={COLOR}
                        strokeWidth={2}
                      />
                    );
                  })}
                </Svg>
              </Pressable>
              <View style={styles.labelRow}>
                {getLabelIndexes(points.length).map((index) => (
                  <ThemedText key={index} style={[styles.axisLabel, { left: Math.min(Math.max(x(index) - 25, 0), width - 50) }]}>
                    {dayjs(points[index].weekId).format("MMM D")}
                  </ThemedText>
                ))}
              </View>
            </>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: Colors.background.secondary,
    borderColor: Colors.cardBorder,
    borderWidth: 1,
    borderRadius: 12,
    padding: 20,
    gap: 8,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
  },
  headerText: {
    gap: 2,
  },
  title: {
    fontFamily: Typography.family.primary.bold,
    fontSize: 17,
  },
  subtitle: {
    fontSize: 12,
    color: Colors.text.secondary,
  },
  latest: {
    alignItems: "flex-end",
  },
  latestValue: {
    fontFamily: Typography.family.primary.bold,
    fontSize: 28,
    lineHeight: 34,
    color: COLOR,
  },
  change: {
    fontSize: 11,
    color: COLOR,
  },
  detail: {
    fontFamily: Typography.family.secondary.medium,
    fontSize: 11,
    color: Colors.text.secondary,
    marginBottom: 4,
  },
  empty: {
    fontSize: 13,
    color: Colors.text.secondary,
    paddingVertical: 24,
    textAlign: "center",
  },
  labelRow: {
    height: 18,
  },
  axisLabel: {
    position: "absolute",
    top: 2,
    width: 50,
    textAlign: "center",
    fontSize: 10,
    color: Colors.text.secondary,
    fontFamily: Typography.family.secondary.regular,
  },
});
