import { niceStep } from "@/components/exercises/RecordProgressChart";
import { ThemedText } from "@/components/themed-text";
import { Colors, Typography } from "@/constants/theme";
import { formatShortDate, formatVolume, VolumePoint } from "@/lib/utils/exerciseRecordDisplay";
import { useState } from "react";
import { LayoutChangeEvent, Pressable, StyleSheet, View } from "react-native";
import Svg, { Path, Rect, Text as SvgText } from "react-native-svg";

type Props = {
  /** Oldest first. */
  points: VolumePoint[];
  unit: string;
  color: string;
  today?: Date;
};

const HEIGHT = 150;
const PAD = { left: 36, right: 4, top: 8, bottom: 4 };
const BAR_GAP = 6;

/**
 * One bar per workout. Tapping a bar shows that workout's volume above the chart;
 * the latest workout is shown until then.
 */
const SessionVolumeChart = ({ points, unit, color, today = new Date() }: Props) => {
  const [width, setWidth] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const onLayout = (event: LayoutChangeEvent) => setWidth(Math.round(event.nativeEvent.layout.width));

  if (!points.length) return null;

  const selected = points.find((point) => point.sessionId === selectedId) ?? points[points.length - 1];
  // Bars start at zero, so the axis does too: 0, half and the top.
  const step = niceStep(Math.max(...points.map((point) => point.value)) / 2);
  const high = Math.ceil(Math.max(...points.map((point) => point.value)) / step) * step;
  const gridValues = [high, high / 2, 0];

  const plotHeight = HEIGHT - PAD.top - PAD.bottom;
  const slot = (width - PAD.left - PAD.right) / points.length;
  const barWidth = Math.max(slot - BAR_GAP, 2);
  const y = (value: number) => PAD.top + (1 - value / high) * plotHeight;
  const grid = gridValues.map((value) => `M${PAD.left},${y(value)}H${width - PAD.right}`).join("");

  return (
    <View style={styles.container}>
      <View style={styles.selection}>
        <ThemedText style={[styles.selectedValue, { color }]}>
          {formatVolume(selected.value)} {unit}
        </ThemedText>
        <ThemedText style={styles.muted}>{formatShortDate(selected.date, today)}</ThemedText>
      </View>
      <View onLayout={onLayout} style={styles.chart} testID="volume-chart">
        {width > 0 && (
          <>
            <Svg width={width} height={HEIGHT} accessibilityLabel="Volume per workout">
              <Path d={grid} stroke={Colors.cardBorder} strokeWidth={1} fill="none" />
              {gridValues.map((value) => (
                <SvgText key={value} x={0} y={y(value) + 4} fontSize={10} fill={Colors.text.secondary}
                  fontFamily={Typography.family.secondary.regular}>
                  {formatVolume(value)}
                </SvgText>
              ))}
              {points.map((point, index) => (
                <Rect
                  key={point.sessionId}
                  x={PAD.left + index * slot + (slot - barWidth) / 2}
                  y={y(point.value)}
                  width={barWidth}
                  height={y(0) - y(point.value)}
                  rx={3}
                  fill={color}
                  opacity={point === selected ? 1 : 0.35}
                />
              ))}
            </Svg>
            {/* Invisible full-height buttons over each bar, so short bars are easy to tap. */}
            <View style={[styles.hitRow, { left: PAD.left, right: PAD.right }]}>
              {points.map((point) => (
                <Pressable
                  key={point.sessionId}
                  style={styles.hit}
                  onPress={() => setSelectedId(point.sessionId)}
                  accessibilityRole="button"
                  accessibilityLabel={`${formatShortDate(point.date, today)}, ${formatVolume(point.value)} ${unit}`}
                />
              ))}
            </View>
          </>
        )}
      </View>
      <View style={[styles.dateRow, { paddingLeft: PAD.left }]}>
        <ThemedText style={styles.muted}>{formatShortDate(points[0].date, today)}</ThemedText>
        <ThemedText style={styles.muted}>{formatShortDate(points[points.length - 1].date, today)}</ThemedText>
      </View>
    </View>
  );
};

export default SessionVolumeChart;

const styles = StyleSheet.create({
  container: {
    gap: 10,
  },
  selection: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: 8,
  },
  selectedValue: {
    fontSize: 20,
    lineHeight: 24,
    fontFamily: Typography.family.primary.bold,
  },
  chart: {
    width: "100%",
    height: HEIGHT,
  },
  hitRow: {
    position: "absolute",
    top: 0,
    bottom: 0,
    flexDirection: "row",
  },
  hit: {
    flex: 1,
  },
  dateRow: {
    flexDirection: "row",
    justifyContent: "space-between",
  },
  muted: {
    fontSize: 12,
    color: Colors.text.secondary,
  },
});
