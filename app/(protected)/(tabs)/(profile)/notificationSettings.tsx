import CrewRecapSetting from "@/components/settings/CrewRecapSetting";
import NotificationSetting from "@/components/settings/NotificationSetting";
import SettingsSection from "@/components/settings/SettingsSection";
import WeeklyPlanReminderSetting from "@/components/settings/WeeklyPlanReminderSetting";
import WeeklyTargetReminderSetting from "@/components/settings/WeeklyTargetReminderSetting";
import { ThemedText } from "@/components/themed-text";
import { Border, Colors, Typography } from "@/constants/theme";
import { useUserStore } from "@/stores/user-store";
import { FontAwesome6 } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { ScrollView, StyleSheet, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

export default function NotificationSettings() {
  const router = useRouter();
  const uid = useUserStore((state) => state.user?.uid ?? "");

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <View style={styles.header}>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Back"
          style={styles.backButton}
          onPress={() => router.back()}
        >
          <FontAwesome6 name="arrow-left" size={14} color={Colors.gray} />
        </TouchableOpacity>
        <ThemedText style={styles.headerText}>Notifications</ThemedText>
        {/* Keeps the title centered. */}
        <View style={styles.headerSpacer} />
      </View>

      {/* The key resets every switch if the signed-in account changes. */}
      <ScrollView key={uid} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <SettingsSection title="THIS DEVICE">
          <NotificationSetting uid={uid} />
        </SettingsSection>

        <SettingsSection title="WEEKLY" note="These apply to every device you use with this account.">
          <WeeklyPlanReminderSetting uid={uid} />
          <WeeklyTargetReminderSetting uid={uid} />
          <CrewRecapSetting uid={uid} />
        </SettingsSection>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { backgroundColor: Colors.background.primary, flex: 1 },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingHorizontal: 24,
    borderBottomWidth: 1,
    borderBottomColor: "#15181c49",
    alignItems: "center",
    height: 65,
  },
  headerText: {
    fontSize: 16,
    lineHeight: 24,
    letterSpacing: 0.4,
    fontFamily: Typography.family.primary.semibold,
  },
  headerSpacer: { width: 40, height: 40 },
  backButton: {
    width: 40,
    height: 40,
    backgroundColor: Colors.background.secondary,
    borderColor: Colors.cardBorder,
    borderWidth: 1,
    borderRadius: Border.radius.md,
    justifyContent: "center",
    alignItems: "center",
  },
  content: { paddingVertical: 16, paddingHorizontal: 24, gap: 20 },
});
