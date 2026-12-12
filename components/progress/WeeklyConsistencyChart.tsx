import { ThemedText } from "@/components/themed-text";
import { Colors, Typography } from "@/constants/theme";
import { ConsistencyChart, ConsistencyStatus } from "@/lib/utils/progress";
import { useState } from "react";
import { GestureResponderEvent, LayoutChangeEvent, Pressable, StyleSheet, View } from "react-native";
import Svg, { Line, Path, Rect, Text as SvgText } from "react-native-svg";

const HEIGHT = 130;
const PAD = { left: 32, right: 4, top: 8, bottom: 4 };
/** Keep x-axis labels from overlapping on long ranges. */
const MAX_LABELS = 8;
const TARGET_LINE_COLOR = "#D1D5DB";

const STATUS_COLORS: Record<ConsistencyStatus, string> = {
  met: Colors.accent.primary,
  missed: "#4B5058",
  deload: Colors.accent.secondary,
  practice: Colors.accent.secondary,
};

/** Training days per week against that week's own target, or weeks met per month on long ranges. */
export default function WeeklyConsistencyChart({ chart }: { chart: ConsistencyChart }) {
  const [width, setWidth] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  const { unit, bars } = chart;
  const isWeekly = unit === "week";

  const onLayout = (event: LayoutChangeEvent) => setWidth(Math.round(event.nativeEvent.layout.width));

  const yMax = isWeekly ? 7 : 1;
  const gridValues = isWeekly ? [0, 2, 4, 6] : [0, 0.5, 1];
  const plotWidth = width - PAD.left - PAD.right;
  const plotHeight = HEIGHT - PAD.top - PAD.bottom;
  const slot = bars.length ? plotWidth / bars.length : 0;
  const barWidth = Math.min(slot * 0.6, 22);
  const y = (value: number) => PAD.top + (1 - value / yMax) * plotHeight;

  // A stepped dashed line, so a change in weekly target shows from the week it took effect.
  let targetLine = "";
  if (isWeekly) {
    bars.forEach((bar, index) => {
      const left = PAD.left + slot * index;
      const top = y(bar.target ?? 0);
      targetLine += index === 0 ? `M${left},${top}H${left + slot}` : `V${top}H${left + slot}`;
    });
  }

  const onPress = (event: GestureResponderEvent) => {
    if (!slot) return;
    const index = Math.floor((event.nativeEvent.locationX - PAD.left) / slot);
    if (index >= 0 && index < bars.length) setSelected(index);
  };

  const labelEvery = Math.ceil(bars.length / MAX_LABELS);
  const selectedBar = selected != null ? (bars[selected] ?? null) : null;

  const statuses = new Set(bars.map((bar) => bar.status));
  const legend = [
    isWeekly && statuses.has("met") && { label: "Target met", color: STATUS_COLORS.met },
    !isWeekly && statuses.has("met") && { label: "Weeks target met", color: STATUS_COLORS.met },
    statuses.has("missed") && { label: "Below target", color: STATUS_COLORS.missed },
    statuses.has("deload") && { label: "Deload", color: STATUS_COLORS.deload },
    statuses.has("practice") && { label: "Practice", color: STATUS_COLORS.practice, faded: true },
    bars.some((bar) => bar.isCurrent) && { label: isWeekly ? "This week" : "This month", outlined: true },
    isWeekly && { label: "Weekly target", line: true },
  ].filter((item) => !!item);

  return (
    <View style={styles.card}>
      <View style={styles.headerText}>
        <ThemedText style={styles.title}>{isWeekly ? "Weekly Consistency" : "Monthly Consistency"}</ThemedText>
        <ThemedText style={styles.subtitle}>
          {isWeekly ? "Training days vs. weekly target" : "Share of weeks you met your target"}
        </ThemedText>
      </View>

      {!bars.length ? (
        <ThemedText style={styles.empty}>Log a workout to start tracking your consistency.</ThemedText>
      ) : (
        <View onLayout={onLayout}>
          <ThemedText style={styles.detail}>{selectedBar ? selectedBar.detail : " "}</ThemedText>
          {width > 0 && (
            <>
              <Pressable
                onPress={onPress}
                accessibilityLabel={`${isWeekly ? "Weekly" : "Monthly"} consistency: ${bars.map((bar) => bar.detail).join("; ")}`}
              >
                <Svg width={width} height={HEIGHT}>
                  {gridValues.map((value) => (
                    <SvgText key={value} x={0} y={y(value) + 4} fontSize={10} fill={Colors.text.secondary}
                      fontFamily={Typography.family.secondary.regular}>
                      {isWeekly ? value : `${value * 100}%`}
                    </SvgText>
                  ))}
                  <Path
                    d={gridValues.map((value) => `M${PAD.left},${y(value)}H${width - PAD.right}`).join("")}
                    stroke={Colors.cardBorder}
                    strokeWidth={1}
                  />
                  {bars.map((bar, index) => {
                    // A short stub keeps empty weeks visible and tappable.
                    const barHeight = Math.max((bar.value / yMax) * plotHeight, 2);
                    return (
                      <Rect
                        key={bar.key}
                        x={PAD.left + slot * index + (slot - barWidth) / 2}
                        y={HEIGHT - PAD.bottom - barHeight}
                        width={barWidth}
                        height={barHeight}
                        rx={2}
                        fill={STATUS_COLORS[bar.status]}
                        // Unfinished periods are faded with a dashed outline; practice weeks are faded blue.
                        fillOpacity={bar.isCurrent || bar.status === "practice" ? 0.5 : 1}
                        stroke={bar.isCurrent ? Colors.accent.primary : index === selected ? Colors.text.primary : "none"}
                        strokeDasharray={bar.isCurrent ? "3 2" : undefined}
                        strokeWidth={1.5}
                      />
                    );
                  })}
                  {isWeekly && (
                    <Path d={targetLine} stroke={TARGET_LINE_COLOR} strokeWidth={1.5} strokeDasharray="4 3" fill="none" />
                  )}
                </Svg>
              </Pressable>
              <View style={styles.labelRow}>
                {bars.map((bar, index) =>
                  index % labelEvery === 0 ? (
                    <ThemedText key={bar.key} style={[styles.axisLabel, { left: PAD.left + slot * index + slot / 2 - 20 }]}>
                      {bar.label}
                    </ThemedText>
                  ) : null,
                )}
              </View>
            </>
          )}
          <View style={styles.legend}>
            {legend.map((item) => (
              <View key={item.label} style={styles.legendItem}>
                {"line" in item ? (
                  // Drawn with SVG: iOS won't draw a dashed border on just one side of a View.
                  <Svg width={14} height={10}>
                    <Line x1={0} y1={5} x2={14} y2={5} stroke={TARGET_LINE_COLOR} strokeWidth={1.5} strokeDasharray="4 3" />
                  </Svg>
                ) : "outlined" in item ? (
                  <View style={[styles.legendSwatch, styles.legendOutlined]} />
                ) : (
                  <View style={[styles.legendSwatch, { backgroundColor: item.color, opacity: "faded" in item ? 0.5 : 1 }]} />
                )}
                <ThemedText style={styles.legendLabel}>{item.label}</ThemedText>
              </View>
            ))}
          </View>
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
    width: 40,
    textAlign: "center",
    fontSize: 10,
    color: Colors.text.secondary,
    fontFamily: Typography.family.secondary.regular,
  },
  legend: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    columnGap: 14,
    rowGap: 6,
    marginTop: 10,
  },
  legendItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  legendSwatch: {
    width: 10,
    height: 10,
    borderRadius: 2,
  },
  legendOutlined: {
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: Colors.accent.primary,
  },
  legendLabel: {
    fontSize: 11,
    color: Colors.text.secondary,
  },
});
