import { ThemedText } from "@/components/themed-text";
import { Border, Colors, Typography } from "@/constants/theme";
import { StyleSheet, TouchableOpacity, View } from "react-native";

export type CrewDetailsTab = "overview" | "feed";

const TABS: { value: CrewDetailsTab; label: string }[] = [
  { value: "overview", label: "Overview" },
  { value: "feed", label: "Feed" },
];

type Props = { selected: CrewDetailsTab; onSelect: (tab: CrewDetailsTab) => void };

/** The switch between a crew's sections. It looks like the Friends / Crews switch. */
export default function CrewDetailsTabs({ selected, onSelect }: Props) {
  return (
    <View style={styles.tabs} accessibilityRole="tablist">
      {TABS.map(({ value, label }) => {
        const isActive = value === selected;
        return (
          <TouchableOpacity
            key={value}
            activeOpacity={0.85}
            style={[styles.tab, isActive && styles.tabActive]}
            onPress={() => onSelect(value)}
            accessibilityRole="tab"
            accessibilityState={{ selected: isActive }}
            accessibilityLabel={label}
          >
            <ThemedText style={[styles.tabText, isActive && styles.tabTextActive]}>{label}</ThemedText>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  tabs: {
    flexDirection: "row",
    padding: 4,
    gap: 4,
    borderRadius: Border.radius.md + 2,
    backgroundColor: Colors.background.secondary,
    borderColor: Colors.cardBorder,
    borderWidth: 1,
  },
  tab: { flex: 1, height: 36, justifyContent: "center", alignItems: "center", borderRadius: Border.radius.md },
  tabActive: { backgroundColor: Colors.inputBorder },
  tabText: { fontSize: 13, color: Colors.icon, fontFamily: Typography.family.primary.semibold },
  tabTextActive: { color: Colors.text.primary },
});
