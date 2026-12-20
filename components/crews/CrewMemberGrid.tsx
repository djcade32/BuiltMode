import { ThemedText } from "@/components/themed-text";
import { Colors, Typography } from "@/constants/theme";
import type { CrewCellLevel, CrewChartBar, CrewGridRow } from "@/lib/crews/progress";
import { useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";

const CELL_GAP = 3;
/** Labels are wider than a cell, so each one gets the space of a few columns. */
const LABELS_ON_SCREEN = 4;

const LEVEL_STYLES: Record<CrewCellLevel, { backgroundColor?: string; borderColor?: string; borderWidth?: number }> = {
  met: { backgroundColor: Colors.accent.primary },
  most: { backgroundColor: "#98803F" },
  some: { backgroundColor: "#665729" },
  missed: { backgroundColor: "#4B5058" },
  deload: { backgroundColor: Colors.accent.secondary },
  notCounted: { borderColor: "#4B5058", borderWidth: 1 },
};

const LEGENDS: Record<Props["unit"], { level: CrewCellLevel; label: string }[]> = {
  week: [
    { level: "met", label: "Met" },
    { level: "missed", label: "Missed" },
    { level: "deload", label: "Deload" },
    { level: "notCounted", label: "Not counted" },
  ],
  month: [
    { level: "met", label: "All weeks met" },
    { level: "most", label: "Most" },
    { level: "some", label: "Half or less" },
    { level: "missed", label: "None" },
    { level: "notCounted", label: "Not counted" },
  ],
};

type Props = {
  unit: "week" | "month";
  rows: CrewGridRow[];
  /** One per column. Only their labels are used here. */
  bars: CrewChartBar[];
  visibleColumns: number;
};

/** Each member's weeks (or months) as a row of colored cells. Names stay put while the cells scroll. */
export default function CrewMemberGrid({ unit, rows, bars, visibleColumns }: Props) {
  const scrollRef = useRef<ScrollView>(null);
  const [width, setWidth] = useState(0);
  const [selected, setSelected] = useState<{ uid: string; key: string } | null>(null);
  const selectedCell = rows.find((row) => row.uid === selected?.uid)?.cells.find((cell) => cell.key === selected?.key);

  const columnWidth = width / visibleColumns;
  const labelEvery = Math.ceil(visibleColumns / LABELS_ON_SCREEN);

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <ThemedText style={styles.title}>{unit === "week" ? "Week by Week" : "Month by Month"}</ThemedText>
        <ThemedText style={styles.detail}>{selectedCell?.detail ?? "Tap a cell for details"}</ThemedText>
      </View>

      <View style={styles.grid}>
        <View style={styles.names}>
          {rows.map((row) => (
            <View key={row.uid} style={styles.row}>
              <ThemedText style={styles.name} numberOfLines={1}>{row.displayName}</ThemedText>
            </View>
          ))}
        </View>
        <ScrollView
          ref={scrollRef}
          horizontal
          style={styles.cells}
          scrollEnabled={bars.length > visibleColumns}
          showsHorizontalScrollIndicator={false}
          onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
          // Start at the latest month when there are more than fit.
          onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: false })}
        >
          {width > 0 && (
            <View>
              {rows.map((row) => (
                <View key={row.uid} style={styles.row}>
                  {row.cells.map((cell) => (
                    <Pressable
                      key={cell.key}
                      style={[styles.cellSlot, { width: columnWidth }]}
                      onPress={() => setSelected({ uid: row.uid, key: cell.key })}
                      accessibilityRole="button"
                      accessibilityLabel={cell.detail}
                    >
                      <View style={[styles.cell, LEVEL_STYLES[cell.level], cell === selectedCell && styles.selected]} />
                    </Pressable>
                  ))}
                </View>
              ))}
              <View style={styles.labels}>
                {bars.map((bar, index) =>
                  // A label on the last narrow column would be cut off by the card's edge.
                  index % labelEvery === 0 && (labelEvery === 1 || index < bars.length - 1) ? (
                    <ThemedText key={bar.key} style={[styles.label, { left: columnWidth * index }]}>{bar.label}</ThemedText>
                  ) : null,
                )}
              </View>
            </View>
          )}
        </ScrollView>
      </View>

      <View style={styles.legend}>
        {LEGENDS[unit].map(({ level, label }) => (
          <View key={level} style={styles.legendItem}>
            <View style={[styles.swatch, LEVEL_STYLES[level]]} />
            <ThemedText style={styles.legendText}>{label}</ThemedText>
          </View>
        ))}
      </View>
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
  header: { gap: 4 },
  title: { fontFamily: Typography.family.primary.bold, fontSize: 17 },
  detail: { fontFamily: Typography.family.secondary.medium, fontSize: 11, color: Colors.text.secondary },
  grid: { flexDirection: "row", gap: 10 },
  names: { width: 88 },
  cells: { flex: 1 },
  row: { flexDirection: "row", alignItems: "center", height: 32 },
  name: { fontSize: 13 },
  // The slot fills the row's height, so a small cell is still easy to tap.
  cellSlot: { height: "100%", justifyContent: "center", paddingRight: CELL_GAP },
  cell: { height: 18, borderRadius: 3 },
  selected: { borderColor: Colors.text.primary, borderWidth: 1.5 },
  labels: { height: 16 },
  label: { position: "absolute", fontSize: 10, lineHeight: 14, color: Colors.text.secondary },
  legend: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", columnGap: 12, rowGap: 6 },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 6 },
  swatch: { width: 10, height: 10, borderRadius: 2 },
  legendText: { fontSize: 11, color: Colors.text.secondary },
});
