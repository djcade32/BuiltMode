import OnboardingView from "@/components/onboarding/OnboardingView";
import { ThemedText } from "@/components/themed-text";
import ThemedButton from "@/components/ui/ThemedButton";
import { Border, Colors, Typography } from "@/constants/theme";
import { requestNotificationPermission } from "@/services/notification-service";
import { useOnboardingStore } from "@/stores/onboarding-store";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React, { useRef, useState } from "react";
import { Alert, Linking, Platform, ScrollView, StyleSheet, TouchableOpacity, View } from "react-native";
import LinearGradient from "react-native-linear-gradient";

export default function Notifications() {
  const router = useRouter();
  const { nextScreen } = useOnboardingStore();
  const [isRequesting, setIsRequesting] = useState(false);
  const busy = useRef(false);
  const continued = useRef(false);

  const continueOnboarding = () => {
    if (continued.current) return;
    continued.current = true;
    nextScreen();
    router.replace(Platform.OS === "ios" || Platform.OS === "android"
      ? "/(protected)/(onboarding)/appleHealth"
      : "/(protected)/(onboarding)/milestoneSharing");
  };

  const openSettings = async () => {
    try {
      await Linking.openSettings();
    } catch {
      Alert.alert("Unable to open Settings", "You can enable notifications in your device Settings later.");
    }
  };

  const handleEnableNotifications = async () => {
    if (busy.current || continued.current) return;
    busy.current = true;
    setIsRequesting(true);
    try {
      const result = await requestNotificationPermission();
      if (result === "settings") {
        Alert.alert(
          "Notifications are turned off",
          "Enable notifications for BuiltMode in your device Settings, then return and tap Enable Notifications again. You can also continue without notifications.",
          [
            { text: "Continue without notifications", style: "cancel", onPress: continueOnboarding },
            { text: "Open Settings", onPress: openSettings },
          ],
        );
      } else {
        continueOnboarding();
      }
    } catch {
      Alert.alert("Unable to enable notifications", "Please try again, or choose Not now to continue onboarding.");
    } finally {
      busy.current = false;
      setIsRequesting(false);
    }
  };

  return (
    <OnboardingView>
      <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
        <View>
          <ThemedText type="subtitle">STAY IN THE{"\n"}LOOP</ThemedText>
          <LinearGradient
            colors={[Colors.background.primary, Colors.accent.primary]}
            start={{ x: 1, y: 0.5 }}
            end={{ x: 0, y: 0.5 }}
            style={styles.titleUnderline}
          />
          <ThemedText style={styles.description}>
            Get notified about friend requests, when your official training week starts, and when your workout timer finishes.
          </ThemedText>
        </View>

        <View style={styles.mainContent}>
          <View style={styles.bell}>
            <Ionicons name="notifications-outline" size={44} color={Colors.accent.primary} />
          </View>
          <ThemedText style={styles.exampleLabel}>EXAMPLE NOTIFICATION</ThemedText>
          <View style={styles.card}>
            <View style={styles.cardHeader}>
              <Ionicons name="timer-outline" size={18} color={Colors.accent.primary} />
              <ThemedText style={styles.appName}>BUILTMODE</ThemedText>
            </View>
            <ThemedText type="defaultSemiBold">Round complete</ThemedText>
            <ThemedText style={styles.cardBody}>Great work!</ThemedText>
          </View>
        </View>

        <View style={styles.footer}>
          <ThemedText style={styles.hint}>
            Your device will ask for permission next. You can change your choice in device Settings anytime.
          </ThemedText>
          <ThemedButton
            title="ENABLE NOTIFICATIONS"
            accessibilityLabel="Enable notifications"
            onPress={handleEnableNotifications}
            isLoading={isRequesting}
            disabled={isRequesting}
          />
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityState={{ disabled: isRequesting }}
            disabled={isRequesting}
            onPress={() => { if (!busy.current) continueOnboarding(); }}
            style={styles.skip}
          >
            <ThemedText style={styles.skipText}>Not now</ThemedText>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </OnboardingView>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, paddingHorizontal: 32, paddingTop: 32, paddingBottom: 20 },
  titleUnderline: { height: 1.5, width: 50, marginTop: 10 },
  description: { color: Colors.icon, fontSize: 14, lineHeight: 22, marginTop: 24 },
  mainContent: { flex: 1, justifyContent: "center", paddingVertical: 32, gap: 16 },
  bell: { alignSelf: "center", padding: 20, borderRadius: Border.radius.md, backgroundColor: Colors.background.secondary, marginBottom: 8 },
  exampleLabel: { color: Colors.text.secondary, fontSize: Typography.size.xs, letterSpacing: 1.2 },
  card: { padding: 20, borderRadius: Border.radius.md, backgroundColor: Colors.background.secondary, borderWidth: 1, borderColor: Colors.inputBorder, gap: 6 },
  cardHeader: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 10 },
  appName: { color: Colors.text.secondary, fontSize: Typography.size.xs, fontFamily: Typography.family.secondary.regular },
  cardBody: { color: Colors.gray, fontSize: 14 },
  footer: { gap: 16 },
  hint: { color: Colors.icon, textAlign: "center", fontSize: 12, lineHeight: 20 },
  skip: { minHeight: 44, alignItems: "center", justifyContent: "center" },
  skipText: { color: Colors.text.secondary, fontSize: 14 },
});
