import { ThemedText } from "@/components/themed-text";
import { Colors, Typography } from "@/constants/theme";
import { useYearRecap } from "@/hooks/user/useYearRecap";
import { isRecapSeason, pluralize, RECAP_YEAR } from "@/lib/utils/yearRecap";
import { useUserStore } from "@/stores/user-store";
import { Feather } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";

/** Offers the yearly recap in January. Shows nothing at other times, or until the recap is ready. */
export default function YearRecapCard() {
  const router = useRouter();
  const homeTimezone = useUserStore((state) => state.user?.homeTimezone);
  const isSeason = !!homeTimezone && isRecapSeason(new Date(), homeTimezone);
  const { data } = useYearRecap({ enabled: isSeason });
  if (!isSeason || data?.status !== "ready") return null;

  return (
    <Pressable
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
      onPress={() => router.push("/(protected)/yearRecap")}
      accessibilityRole="button"
    >
      <View style={styles.info}>
        <ThemedText style={styles.title}>Your {RECAP_YEAR} is ready</ThemedText>
        <ThemedText style={styles.description}>
          {pluralize(data.recap.activeDateKeys.length, "day")} built. See what you did with your year.
        </ThemedText>
      </View>
      <Feather name="chevron-right" size={22} color={Colors.accent.primary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 20,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#C6A34A70",
    backgroundColor: "#C6A34A08",
  },
  pressed: { opacity: 0.7 },
  info: { flex: 1, gap: 6 },
  title: { fontFamily: Typography.family.primary.bold, fontSize: 20 },
  description: { fontSize: 13, lineHeight: 20, color: Colors.gray },
});
