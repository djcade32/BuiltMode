import OnboardingView from "@/components/onboarding/OnboardingView";
import { ThemedText } from "@/components/themed-text";
import ThemedButton from "@/components/ui/ThemedButton";
import { Border, Colors } from "@/constants/theme";
import { requestRunLocation } from "@/services/run-location-service";
import { useOnboardingStore } from "@/stores/onboarding-store";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useRef, useState } from "react";
import { ScrollView, StyleSheet, TouchableOpacity, View } from "react-native";
import LinearGradient from "react-native-linear-gradient";

export default function Location() {
  const router = useRouter();
  const { nextScreen } = useOnboardingStore();
  const [isRequesting, setIsRequesting] = useState(false);
  // Blocks a second tap before the buttons show as disabled.
  const busy = useRef(false);

  const continueOnboarding = () => {
    nextScreen();
    router.replace("/(protected)/(onboarding)/milestoneSharing");
  };

  const handleContinue = async () => {
    if (busy.current) return;
    busy.current = true;
    setIsRequesting(true);
    // Runs still work without location, so any answer moves on.
    await requestRunLocation();
    continueOnboarding();
  };

  const handleSkip = () => {
    if (busy.current) return;
    busy.current = true;
    continueOnboarding();
  };

  return (
    <OnboardingView>
      <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
        <View>
          <ThemedText type="subtitle">MEASURE{"\n"}YOUR RUNS</ThemedText>
          <LinearGradient
            colors={[Colors.background.primary, Colors.accent.primary]}
            start={{ x: 1, y: 0.5 }}
            end={{ x: 0, y: 0.5 }}
            style={styles.titleUnderline}
          />
          <ThemedText style={styles.description}>
            BuiltMode uses your location to measure your distance and pace when you run outdoors, even with your phone
            locked.
          </ThemedText>
        </View>

        <View style={styles.mainContent}>
          <View style={styles.card}>
            <Ionicons name="location-outline" size={32} color={Colors.accent.primary} />
            <ThemedText type="defaultSemiBold">Only while you’re on a run</ThemedText>
            <ThemedText style={styles.cardBody}>
              Your location is used from the time you start a run until you finish it. Your route isn’t saved.
            </ThemedText>
          </View>
        </View>

        <View style={styles.footer}>
          <ThemedText style={styles.hint}>
            Your device will ask for permission next. If you skip this, BuiltMode will ask before your first outdoor run.
          </ThemedText>
          <ThemedButton title="CONTINUE" onPress={handleContinue} isLoading={isRequesting} disabled={isRequesting} />
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityState={{ disabled: isRequesting }}
            disabled={isRequesting}
            onPress={handleSkip}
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
  mainContent: { flex: 1, justifyContent: "center", paddingVertical: 32 },
  card: { padding: 20, gap: 16, borderRadius: Border.radius.md, backgroundColor: Colors.background.secondary, borderWidth: 1, borderColor: Colors.inputBorder },
  cardBody: { color: Colors.gray, fontSize: 14, lineHeight: 22 },
  footer: { gap: 16 },
  hint: { color: Colors.icon, textAlign: "center", fontSize: 12, lineHeight: 20 },
  skip: { minHeight: 44, alignItems: "center", justifyContent: "center" },
  skipText: { color: Colors.text.secondary, fontSize: 14 },
});
