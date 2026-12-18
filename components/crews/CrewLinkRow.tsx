import { ThemedText } from "@/components/themed-text";
import { Colors, Typography } from "@/constants/theme";
import { FontAwesome6 } from "@expo/vector-icons";
import { ComponentProps } from "react";
import { StyleSheet, TouchableOpacity, View } from "react-native";

type Props = {
  icon: ComponentProps<typeof FontAwesome6>["name"];
  title: string;
  subtitle: string;
  onPress: () => void;
};

/** A row on Crew Details that opens another crew screen, such as the leaderboard. */
export default function CrewLinkRow({ icon, title, subtitle, onPress }: Props) {
  return (
    <TouchableOpacity
      activeOpacity={0.8}
      style={styles.card}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${subtitle}`}
    >
      <View style={styles.icon}>
        <FontAwesome6 name={icon} size={16} color={Colors.accent.primary} />
      </View>
      <View style={styles.info}>
        <ThemedText style={styles.title}>{title}</ThemedText>
        <ThemedText style={styles.subtitle}>{subtitle}</ThemedText>
      </View>
      <FontAwesome6 name="chevron-right" size={14} color={Colors.icon} />
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    backgroundColor: Colors.background.secondary,
    borderColor: Colors.cardBorder,
    borderWidth: 1,
    borderRadius: 12,
  },
  icon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: "rgba(211, 174, 75, 0.14)",
    justifyContent: "center",
    alignItems: "center",
  },
  info: { flex: 1, gap: 4 },
  title: { fontSize: 15, fontFamily: Typography.family.primary.semibold },
  subtitle: { fontSize: 13, color: Colors.text.secondary },
});
