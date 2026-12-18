import { ThemedText } from "@/components/themed-text";
import { Colors, Typography } from "@/constants/theme";
import type { Crew } from "@builtmode/shared";
import { useEffect, useRef } from "react";
import { LayoutRectangle, ScrollView, StyleSheet, TouchableOpacity } from "react-native";

/** Matches the row's side padding, so a revealed chip doesn't sit flush against the screen edge. */
const EDGE_GAP = 24;

const chipKey = (crewId: string | null) => crewId ?? "all";

type Props = {
  crews: Crew[];
  selectedCrewId: string | null;
  onSelect: (crewId: string | null) => void;
};

/** "All" plus one chip per crew, above the Feed. Picking a crew shows only its members' posts. */
export default function CrewFeedChips({ crews, selectedCrewId, onSelect }: Props) {
  const chips = [{ id: null, label: "All" }, ...crews.map((crew) => ({ id: crew.crewId, label: crew.name }))];

  // Where each chip is in the row, and which part of the row is on screen, so the selected chip
  // can be scrolled into view (e.g. after View Crew Feed picks a crew far down the list).
  const scrollRef = useRef<ScrollView>(null);
  const chipLayouts = useRef<Record<string, LayoutRectangle>>({});
  const visibleArea = useRef({ x: 0, width: 0 });

  /** Scrolls just enough to show the chip; a chip that's already fully visible stays put. */
  const revealChip = (crewId: string | null, animated: boolean) => {
    const chip = chipLayouts.current[chipKey(crewId)];
    const { x: visibleX, width: visibleWidth } = visibleArea.current;
    if (!chip || visibleWidth === 0) return;

    if (chip.x < visibleX) {
      scrollRef.current?.scrollTo({ x: Math.max(0, chip.x - EDGE_GAP), animated });
    } else if (chip.x + chip.width > visibleX + visibleWidth) {
      scrollRef.current?.scrollTo({ x: chip.x + chip.width + EDGE_GAP - visibleWidth, animated });
    }
  };

  useEffect(() => {
    revealChip(selectedCrewId, true);
    // Only a new selection should move the strip, not a re-render.
  }, [selectedCrewId]);

  return (
    <ScrollView
      ref={scrollRef}
      horizontal
      onLayout={(event) => {
        visibleArea.current.width = event.nativeEvent.layout.width;
      }}
      onScroll={(event) => {
        visibleArea.current.x = event.nativeEvent.contentOffset.x;
      }}
      scrollEventThrottle={16}
      showsHorizontalScrollIndicator={false}
      style={styles.scroll}
      contentContainerStyle={styles.row}
      accessibilityRole="tablist"
    >
      {chips.map((chip) => {
        const isSelected = chip.id === selectedCrewId;
        return (
          <TouchableOpacity
            key={chipKey(chip.id)}
            onLayout={(event) => {
              chipLayouts.current[chipKey(chip.id)] = event.nativeEvent.layout;
              // On first render the chips are measured after the selection is known.
              if (isSelected) revealChip(chip.id, false);
            }}
            activeOpacity={0.85}
            style={[styles.chip, isSelected && styles.chipSelected]}
            onPress={() => onSelect(chip.id)}
            accessibilityRole="tab"
            accessibilityState={{ selected: isSelected }}
            accessibilityLabel={chip.id ? `${chip.label} crew feed` : "All posts"}
          >
            <ThemedText style={[styles.label, isSelected && styles.labelSelected]} numberOfLines={1}>
              {chip.label}
            </ThemedText>
          </TouchableOpacity>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  // A ScrollView grows to fill its parent by default, which would push the feed down.
  scroll: { flexGrow: 0 },
  // The strip runs edge to edge; the side padding lines "All" up with the posts below.
  row: { gap: 8, paddingVertical: 12, paddingHorizontal: 24 },
  chip: {
    height: 32,
    maxWidth: 200,
    paddingHorizontal: 14,
    borderRadius: 16,
    justifyContent: "center",
    // Lighter than the post cards, with a shadow, so the chips read as raised above the feed.
    backgroundColor: Colors.inputBorder,
    borderWidth: 1,
    borderColor: Colors.inputBorder,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.45,
    shadowRadius: 6,
    elevation: 4,
  },
  chipSelected: { backgroundColor: Colors.accent.primary, borderColor: Colors.accent.primary },
  label: { fontSize: 13, color: Colors.text.secondary, fontFamily: Typography.family.primary.semibold },
  labelSelected: { color: Colors.background.primary },
});
