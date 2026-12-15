import { ThemedText } from "@/components/themed-text";
import { Colors, Typography } from "@/constants/theme";
import { formatShortDate, RecordChartPoint } from "@/lib/utils/exerciseRecordDisplay";
import { useState } from "react";
import { GestureResponderEvent, LayoutChangeEvent, Pressable, StyleSheet, View } from "react-native";
import Svg, { Circle, Defs, LinearGradient, Path, Stop, Text as SvgText } from "react-native-svg";

type Props = {
  points: RecordChartPoint[];
  color: string;
  /** Formats a value for the axis and the latest-value label, e.g. 263 -> "263 lbs". */
  formatValue: (value: number, withUnit: boolean) => string;
  today?: Date;
};

const HEIGHT = 170;
const PAD = { left: 36, right: 10, top: 26, bottom: 6 };
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAY_MS = 24 * 60 * 60 * 1000;

/** A rounded step (1, 2 or 5 × 10^n) so axis labels land on tidy numbers. */
export function niceStep(rough: number): number {
  const power = 10 ** Math.floor(Math.log10(rough));
  const fraction = rough / power;
  return (fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 5 ? 5 : 10) * power;
}

/** The lowest and highest axis values, with room above and below the data. */
export function getValueRange(values: number[]): { low: number; high: number } {
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || Math.max(Math.abs(max) * 0.2, 1);
  const step = niceStep(span / 2);
  const low = Math.max(0, Math.floor((min - span * 0.25) / step) * step);
  return { low, high: Math.max(low + step * 2, Math.ceil((max + span * 0.1) / step) * step) };
}

/**
 * A step line of PRs over time: each record holds until the next one is set, then the
 * line jumps up. The line runs on to today so the gap since the last PR is visible.
 * Tap the chart to read the PR nearest the tap.
 */
const RecordProgressChart = ({ points, color, formatValue, today = new Date() }: Props) => {
  const [width, setWidth] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  const onLayout = (event: LayoutChangeEvent) => setWidth(Math.round(event.nativeEvent.layout.width));

  if (!points.length) return null;

  const { low, high } = getValueRange(points.map((point) => point.value));
  const start = points[0].date.getTime();
  // At least a week wide so a single PR doesn't sit on the right edge.
  const end = Math.max(today.getTime(), points[points.length - 1].date.getTime(), start + 7 * DAY_MS);
  const plotWidth = width - PAD.left - PAD.right;
  const x = (time: number) => PAD.left + ((time - start) / (end - start)) * plotWidth;
  const y = (value: number) => PAD.top + (1 - (value - low) / (high - low)) * (HEIGHT - PAD.top - PAD.bottom);

  const xy = points.map((point) => [x(point.date.getTime()), y(point.value)] as const);
  let line = `M${xy[0][0]},${xy[0][1]}`;
  for (const [px, py] of xy.slice(1)) line += `H${px}V${py}`;
  line += `H${width - PAD.right}`;
  const area = `${line}V${HEIGHT - PAD.bottom}H${xy[0][0]}Z`;

  const middle = (low + high) / 2;
  const gridValues = [high, middle, low];
  const grid = gridValues.map((value) => `M${PAD.left},${y(value)}H${width - PAD.right}`).join("");

  const months: { label: string; left: number }[] = [];
  for (let d = new Date(points[0].date.getFullYear(), points[0].date.getMonth() + 1, 1); d.getTime() <= end; ) {
    months.push({ label: MONTHS[d.getMonth()], left: x(d.getTime()) });
    d = new Date(d.getFullYear(), d.getMonth() + 1, 1);
  }
  // Keep at most six month labels so they never overlap.
  const every = Math.ceil(months.length / 6);
  const monthLabels = months.filter((_, index) => index % every === 0);

  const [lastX, lastY] = xy[xy.length - 1];
  const lastValue = points[points.length - 1].value;

  // PRs are placed by date, not evenly, so pick the dot nearest the tap.
  const onPress = (event: GestureResponderEvent) => {
    const tapX = event.nativeEvent.locationX;
    const distances = xy.map(([px]) => Math.abs(px - tapX));
    setSelected(distances.indexOf(Math.min(...distances)));
  };
  const selectedPoint = selected != null ? (points[selected] ?? null) : null;
  const describe = (point: RecordChartPoint) => `${formatShortDate(point.date, today)} · ${formatValue(point.value, true)}`;

  return (
    <View onLayout={onLayout} style={styles.container} testID="record-chart">
      <ThemedText style={styles.detail}>{selectedPoint ? describe(selectedPoint) : " "}</ThemedText>
      {width > 0 && (
        <>
          <Pressable
            onPress={onPress}
            accessibilityLabel={`Personal records over time: ${points.map(describe).join("; ")}`}
          >
            <Svg width={width} height={HEIGHT}>
              <Defs>
                <LinearGradient id="recordFill" x1="0" y1="0" x2="0" y2="1">
                  <Stop offset="0" stopColor={color} stopOpacity={0.28} />
                  <Stop offset="1" stopColor={color} stopOpacity={0} />
                </LinearGradient>
              </Defs>
              <Path d={grid} stroke={Colors.cardBorder} strokeWidth={1} fill="none" />
              {gridValues.map((value) => (
                <SvgText key={value} x={0} y={y(value) + 4} fontSize={10} fill={Colors.text.secondary}
                  fontFamily={Typography.family.secondary.regular}>
                  {formatValue(value, false)}
                </SvgText>
              ))}
              <Path d={area} fill="url(#recordFill)" />
              <Path d={line} stroke={color} strokeWidth={2.5} fill="none" strokeLinejoin="round" />
              {selected != null && selectedPoint && (
                <Path d={`M${xy[selected][0]},${PAD.top}V${HEIGHT - PAD.bottom}`} stroke={Colors.gray} strokeWidth={1} />
              )}
              {xy.slice(0, -1).map(([px, py], index) => (
                <Circle key={index} cx={px} cy={py} r={index === selected ? 5 : 3.5} fill={Colors.background.secondary}
                  stroke={color} strokeWidth={2} />
              ))}
              <Circle cx={lastX} cy={lastY} r={5} fill={color} />
              {/* Label on the side of the dot with more room. */}
              <SvgText
                x={lastX > width / 2 ? lastX - 8 : lastX + 8}
                y={lastY - 10}
                textAnchor={lastX > width / 2 ? "end" : "start"}
                fontSize={13}
                fontWeight="700"
                fill={color}
              >
                {formatValue(lastValue, true)}
              </SvgText>
            </Svg>
          </Pressable>
          <View style={styles.monthRow}>
            {monthLabels.map((month) => (
              <ThemedText key={`${month.label}-${month.left}`} style={[styles.month, { left: month.left - 20 }]}>
                {month.label}
              </ThemedText>
            ))}
          </View>
        </>
      )}
    </View>
  );
};

export default RecordProgressChart;

const styles = StyleSheet.create({
  container: {
    width: "100%",
    minHeight: HEIGHT + 38,
  },
  detail: {
    fontFamily: Typography.family.secondary.medium,
    fontSize: 11,
    color: Colors.text.secondary,
    marginBottom: 4,
  },
  monthRow: {
    height: 18,
  },
  month: {
    position: "absolute",
    top: 2,
    width: 40,
    textAlign: "center",
    fontSize: 10,
    color: Colors.text.secondary,
    fontFamily: Typography.family.secondary.regular,
  },
});
