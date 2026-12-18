import { ThemedText } from "@/components/themed-text";
import { Colors, Typography } from "@/constants/theme";
import type { CrewChartBar } from "@/lib/crews/progress";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";

const PLOT_HEIGHT = 110;
/** Keep the labels under the bars from overlapping on long ranges. */
const MAX_LABELS = 6;

type Props = { unit: "week" | "month"; bars: CrewChartBar[] };

/** One bar per week or month: the share of members' weekly targets that were met. Tap a bar for the numbers. */
export default function CrewWeeklyChart({ unit, bars }: Props) {
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const selected = bars.find((bar) => bar.key === selectedKey);
  const labelEvery = Math.ceil(bars.length / MAX_LABELS);

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <ThemedText style={styles.title}>Crew Consistency</ThemedText>
        <ThemedText style={styles.subtitle}>
          {unit === "week" ? "Members who met their target each week" : "Share of weekly targets met each month"}
        </ThemedText>
      </View>
      <ThemedText style={styles.detail}>{selected?.detail ?? "Tap a bar for details"}</ThemedText>

      <View style={styles.plot}>
        {bars.map((bar) => (
          <Pressable
            key={bar.key}
            style={styles.slot}
            onPress={() => setSelectedKey(bar.key)}
            accessibilityRole="button"
            accessibilityLabel={bar.detail}
          >
            <View
              style={[
                styles.bar,
                // A short stub keeps empty weeks visible.
                { height: Math.max(bar.value * PLOT_HEIGHT, 3) },
                bar.isHighlighted && styles.highlighted,
                bar.key === selectedKey && styles.selected,
              ]}
            />
          </Pressable>
        ))}
      </View>
      <View style={styles.labels}>
        {bars.map((bar, index) => (
          <View key={bar.key} style={styles.labelSlot}>
            {index % labelEvery === 0 && <ThemedText style={styles.label}>{bar.label}</ThemedText>}
          </View>
        ))}
      </View>

      {unit === "week" && (
        <View style={styles.legend}>
          <View style={[styles.swatch, styles.highlighted]} />
          <ThemedText style={styles.legendText}>Everyone met target</ThemedText>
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
    padding: 16,
    gap: 10,
  },
  header: { gap: 2 },
  title: { fontFamily: Typography.family.primary.bold, fontSize: 17 },
  subtitle: { fontSize: 12, color: Colors.text.secondary },
  detail: { fontFamily: Typography.family.secondary.medium, fontSize: 11, color: Colors.text.secondary },
  plot: {
    flexDirection: "row",
    height: PLOT_HEIGHT,
    borderBottomColor: Colors.cardBorder,
    borderBottomWidth: 1,
  },
  slot: { flex: 1, height: "100%", justifyContent: "flex-end", alignItems: "center" },
  bar: { width: "65%", maxWidth: 28, borderTopLeftRadius: 3, borderTopRightRadius: 3, backgroundColor: "#4B5058" },
  highlighted: { backgroundColor: Colors.accent.primary },
  selected: { borderColor: Colors.text.primary, borderWidth: 1.5 },
  labels: { flexDirection: "row", height: 16 },
  labelSlot: { flex: 1, alignItems: "center" },
  // Wider than its slot on long ranges, so it can spill over the unlabeled neighbors.
  label: { width: 40, textAlign: "center", fontSize: 10, lineHeight: 14, color: Colors.text.secondary },
  legend: { flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 6 },
  swatch: { width: 10, height: 10, borderRadius: 2 },
  legendText: { fontSize: 11, color: Colors.text.secondary },
});
