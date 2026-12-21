import OnboardingView from "@/components/onboarding/OnboardingView";
import { ThemedText } from "@/components/themed-text";
import ThemedButton from "@/components/ui/ThemedButton";
import { Border, Colors } from "@/constants/theme";
import { requestAppleHealthWorkoutAuthorization } from "@/services/apple-health-service";
import { getHealthAppName, isHealthExportPlatform } from "@/services/health-platform";
import { useAppleHealthPreferencesStore } from "@/stores/apple-health-preferences-store";
import { useAuthStore } from "@/stores/auth-store";
import { useOnboardingStore } from "@/stores/onboarding-store";
import { Ionicons } from "@expo/vector-icons";
import { Redirect, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Alert, Platform, ScrollView, StyleSheet, TouchableOpacity, View } from "react-native";
import LinearGradient from "react-native-linear-gradient";

export default function AppleHealth() {
  const router = useRouter();
  const { nextScreen } = useOnboardingStore();
  const { user } = useAuthStore();
  const appName = getHealthAppName();
  const isAndroid = Platform.OS === "android";
  const uid = user?.uid;
  const [isRequesting, setIsRequesting] = useState(false);
  const busy = useRef(false);
  const continued = useRef(false);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const isCurrentAccount = () => mounted.current && !!uid && useAuthStore.getState().user?.uid === uid;
  const continueOnboarding = () => {
    if (!isCurrentAccount() || continued.current) return;
    continued.current = true;
    nextScreen();
    router.replace("/(protected)/(onboarding)/milestoneSharing");
  };

  const handleConnect = async () => {
    if (!isCurrentAccount() || busy.current || continued.current) return;
    busy.current = true;
    setIsRequesting(true);
    try {
      const result = await requestAppleHealthWorkoutAuthorization();
      if (!isCurrentAccount()) return;
      if (result === "authorized") {
        useAppleHealthPreferencesStore.getState().setEnabled(uid!, true);
        continueOnboarding();
      } else if (result === "denied" || result === "unavailable") {
        Alert.alert(
          result === "denied" ? `${appName} access is off` : `${appName} unavailable`,
          result === "denied"
            ? `You can allow BuiltMode to write workouts in ${isAndroid ? "Health Connect settings" : "the Health app"} later, then connect through BuiltMode Settings. You can continue onboarding without connecting.`
            : isAndroid
              ? "Health Connect is not installed or needs an update. You can install it from Google Play later and connect through BuiltMode Settings."
              : "Apple Health is not available on this device or in this app build. You can continue without connecting.",
          [{ text: "Continue", onPress: continueOnboarding }],
        );
      } else {
        continueOnboarding();
      }
    } catch {
      if (isCurrentAccount()) {
        Alert.alert(`Unable to connect ${appName}`, "Please try again, or choose Not now to continue onboarding.");
      }
    } finally {
      busy.current = false;
      if (mounted.current) setIsRequesting(false);
    }
  };

  if (!isHealthExportPlatform()) return <Redirect href="/(protected)/(onboarding)/milestoneSharing" />;

  return (
    <OnboardingView>
      <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
        <View>
          <ThemedText type="subtitle">KEEP YOUR WORKOUTS{"\n"}TOGETHER</ThemedText>
          <LinearGradient
            colors={[Colors.background.primary, Colors.accent.primary]}
            start={{ x: 1, y: 0.5 }} end={{ x: 0, y: 0.5 }} style={styles.titleUnderline}
          />
          <ThemedText style={styles.description}>
            Automatically save workouts you complete in BuiltMode to {appName}, including workout type, time, and duration.
          </ThemedText>
        </View>

        <View style={styles.mainContent}>
          <View style={styles.card}>
            <Ionicons name="barbell-outline" size={32} color={Colors.accent.primary} />
            <ThemedText type="defaultSemiBold">Your training, in your health history</ThemedText>
            <ThemedText style={styles.cardBody}>
              Connect once to save future completed workouts. If you wear a watch or tracker, BuiltMode can also read the active calories recorded during your workouts and show them to you, and skip saving a workout your watch already logged so it isn’t counted twice.
            </ThemedText>
          </View>
          <ThemedText style={styles.description}>
            This connects your BuiltMode account to this device’s {appName}. Only connect if these workouts belong in your health history.
          </ThemedText>
        </View>

        <View style={styles.footer}>
          <ThemedText style={styles.hint}>
            You can turn this off in BuiltMode Settings anytime. Turning it off won’t delete workouts already saved to {appName}.
          </ThemedText>
          <ThemedButton
            title={`CONNECT ${appName.toUpperCase()}`} accessibilityLabel={`Connect ${appName}`}
            onPress={handleConnect} disabled={isRequesting || !uid}
          />
          <TouchableOpacity
            accessibilityRole="button" accessibilityState={{ disabled: isRequesting || !uid }}
            disabled={isRequesting || !uid} style={styles.skip}
            onPress={() => { if (!busy.current) continueOnboarding(); }}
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
  mainContent: { flex: 1, justifyContent: "center", paddingVertical: 32 },
  card: { padding: 20, gap: 16, borderRadius: Border.radius.md, backgroundColor: Colors.background.secondary, borderWidth: 1, borderColor: Colors.inputBorder },
  cardBody: { color: Colors.gray, fontSize: 14, lineHeight: 22 },
  footer: { gap: 16 },
  hint: { color: Colors.icon, textAlign: "center", fontSize: 12, lineHeight: 20 },
  skip: { minHeight: 44, alignItems: "center", justifyContent: "center" },
  skipText: { color: Colors.text.secondary, fontSize: 14 },
});
