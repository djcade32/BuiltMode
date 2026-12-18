import { ThemedText } from "@/components/themed-text";
import { Border, Colors, Typography } from "@/constants/theme";
import { FontAwesome6 } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { ReactNode } from "react";
import { StyleSheet, TouchableOpacity, View } from "react-native";

type Props = {
  title: string;
  subtitle?: string;
  /** Shown on the right, such as a "…" menu. Leave out for an empty space. */
  right?: ReactNode;
};

/** The back button and centered title shared by the crew screens, matching the Friends screen. */
export default function CrewScreenHeader({ title, subtitle, right }: Props) {
  const router = useRouter();
  return (
    <View style={styles.header}>
      <TouchableOpacity
        activeOpacity={0.8}
        style={styles.iconContainer}
        onPress={() => router.back()}
        accessibilityRole="button"
        accessibilityLabel="Back"
      >
        <FontAwesome6 name="arrow-left" size={14} color={Colors.gray} />
      </TouchableOpacity>

      <View style={styles.titleContainer}>
        <ThemedText style={styles.title} numberOfLines={1}>{title}</ThemedText>
        {subtitle ? <ThemedText style={styles.subtitle} numberOfLines={1}>{subtitle}</ThemedText> : null}
      </View>

      <View style={styles.side}>{right}</View>
    </View>
  );
}

export const crewHeaderStyles = StyleSheet.create({
  iconContainer: {
    width: 40,
    height: 40,
    backgroundColor: Colors.background.secondary,
    borderColor: Colors.cardBorder,
    borderWidth: 1,
    borderRadius: Border.radius.md,
    justifyContent: "center",
    alignItems: "center",
  },
});

const styles = StyleSheet.create({
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 24,
    height: 65,
    borderBottomWidth: 1,
    borderBottomColor: "#15181c49",
    gap: 12,
  },
  iconContainer: crewHeaderStyles.iconContainer,
  titleContainer: { flex: 1, alignItems: "center", gap: 2 },
  title: { fontSize: 16, lineHeight: 24, letterSpacing: 0.4, fontFamily: Typography.family.primary.semibold },
  subtitle: { fontSize: 10, lineHeight: 15, letterSpacing: 0.5, color: Colors.icon },
  side: { width: 40, height: 40, alignItems: "flex-end", justifyContent: "center" },
});
