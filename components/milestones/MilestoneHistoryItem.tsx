import { Pressable, StyleSheet, View } from "react-native";
import { Feather, FontAwesome6 } from "@expo/vector-icons";
import { Milestone } from "@/packages/shared/src/schemas/milestone";
import { ThemedText } from "@/components/themed-text";
import { Colors, Typography } from "@/constants/theme";
import { getMilestoneDetails } from "./milestoneDetails";

type Props = { milestone: Milestone; onShare: (milestone: Milestone) => void; disabled?: boolean };
export default function MilestoneHistoryItem({ milestone, onShare, disabled = false }: Props) {
  const { type, threshold } = milestone;
  const { icon, title, description } = getMilestoneDetails(type, threshold);
  const date = new Date(milestone.achievedAt).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
  const isShared = milestone.sharedAt !== null;
  return (
    <View style={styles.card}>
      <View style={styles.row}>
        <View style={styles.numberBox}>
          <ThemedText style={styles.number} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{threshold}</ThemedText>
          <FontAwesome6
            name={icon}
            size={14}
            color={Colors.accent.primary}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          />
        </View>
        <View style={styles.copy}>
          <ThemedText style={styles.title}>{title}</ThemedText>
          <ThemedText style={styles.muted}>{date}</ThemedText>
        </View>
      </View>
      <ThemedText style={styles.muted}>{description}</ThemedText>
      {/* Both footer states share one height so every card lines up. */}
      <View style={styles.footer}>
        {isShared ? (
          <View style={styles.status}>
            <Feather name="check-circle" size={14} color={Colors.icon} />
            <ThemedText style={styles.sharedText}>SHARED WITH FRIENDS</ThemedText>
          </View>
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Share ${title}`}
            disabled={disabled}
            hitSlop={10}
            style={[styles.status, disabled && styles.disabled]}
            onPress={() => onShare(milestone)}
          >
            <Feather name="upload" size={14} color={Colors.accent.primary} />
            <ThemedText style={styles.shareText}>SHARE MILESTONE</ThemedText>
          </Pressable>
        )}
      </View>
    </View>
  );
}
const styles = StyleSheet.create({
  card: { padding: 16, gap: 12, borderRadius: 12, borderWidth: 1, borderColor: Colors.cardBorder, backgroundColor: Colors.background.secondary },
  row: { flexDirection: "row", alignItems: "center", gap: 14 },
  numberBox: { width: 58, alignItems: "center", gap: 2 },
  number: { color: Colors.accent.primary, fontSize: 28, lineHeight: 34, fontFamily: Typography.family.primary.bold },
  copy: { flex: 1, minWidth: 0, gap: 4 },
  title: { fontSize: 15, lineHeight: 21, fontFamily: Typography.family.primary.semibold },
  muted: { fontSize: 12, lineHeight: 18, color: Colors.icon },
  footer: {
    height: 40,
    marginTop: 4,
    borderTopWidth: 1,
    borderTopColor: Colors.cardBorder,
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "flex-end",
  },
  status: { flexDirection: "row", alignItems: "center", gap: 8 },
  shareText: { color: Colors.accent.primary, fontSize: 11, letterSpacing: 0.8, fontFamily: Typography.family.primary.semibold },
  sharedText: { color: Colors.icon, fontSize: 11, letterSpacing: 0.8, fontFamily: Typography.family.primary.semibold },
  disabled: { opacity: 0.5 },
});
