import OnboardingView from "@/components/onboarding/OnboardingView";
import { ThemedText } from "@/components/themed-text";
import ThemedButton from "@/components/ui/ThemedButton";
import { Border, Colors, Typography } from "@/constants/theme";
import { useAuthStore } from "@/stores/auth-store";
import { useOnboardingStore } from "@/stores/onboarding-store";
import { Feather } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useRef } from "react";
import { ScrollView, StyleSheet, TouchableOpacity, View } from "react-native";
import LinearGradient from "react-native-linear-gradient";

export default function MilestoneSharing() {
  const uid = useAuthStore().user?.uid;
  return <MilestoneSharingStep key={uid ?? "signed-out"} uid={uid} />;
}

function MilestoneSharingStep({ uid }: { uid: string | undefined }) {
  const router = useRouter();
  const { setAutomaticallyShareMilestones, nextScreen } = useOnboardingStore();
  const continued = useRef(false);

  const choose = (enabled: boolean) => {
    if (continued.current || !uid || useAuthStore.getState().user?.uid !== uid) return;
    continued.current = true;
    setAutomaticallyShareMilestones(enabled);
    nextScreen();
    router.replace("/(protected)/(onboarding)/modeScore");
  };

  return (
    <OnboardingView>
      <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
        <View>
          <ThemedText type="subtitle">CELEBRATE YOUR{"\n"}CONSISTENCY</ThemedText>
          <LinearGradient
            colors={[Colors.background.primary, Colors.accent.primary]}
            start={{ x: 1, y: 0.5 }} end={{ x: 0, y: 0.5 }} style={styles.titleUnderline}
          />
          <ThemedText style={styles.description}>
            Automatically share major milestones with your BuiltMode friends as you build consistency.
          </ThemedText>
        </View>

        <View style={styles.mainContent}>
          <ThemedText style={styles.exampleLabel}>EXAMPLE MILESTONE</ThemedText>
          <View style={styles.card}>
            <View style={styles.cardHeader}>
              <Feather name="flag" size={18} color={Colors.accent.primary} />
              <ThemedText style={styles.badge}>MILESTONE REACHED</ThemedText>
            </View>
            <ThemedText type="defaultSemiBold">4 weeks of discipline.</ThemedText>
            <ThemedText style={styles.cardBody}>
              Four qualifying weeks of meeting your training target. Discipline is built, not given.
            </ThemedText>
          </View>
          <View style={styles.privacy}>
            <Feather name="lock" size={14} color={Colors.icon} />
            <ThemedText style={styles.cardBody}>Visible to friends only</ThemedText>
          </View>
        </View>

        <View style={styles.footer}>
          <ThemedText style={styles.hint}>
            Sharing is off unless you enable it. Only future milestones will be shared automatically.
            You can change this anytime in Settings, or share milestones yourself.
          </ThemedText>
          <ThemedButton
            title="ENABLE AUTOMATIC SHARING"
            accessibilityLabel="Enable automatic sharing"
            disabled={!uid}
            onPress={() => choose(true)}
          />
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityState={{ disabled: !uid }}
            disabled={!uid}
            style={styles.skip}
            onPress={() => choose(false)}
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
  exampleLabel: { color: Colors.text.secondary, fontSize: Typography.size.xs, letterSpacing: 1.2 },
  card: {
    padding: 20, gap: 12, borderRadius: Border.radius.md,
    backgroundColor: Colors.background.secondary, borderWidth: 1, borderColor: Colors.inputBorder,
  },
  cardHeader: { flexDirection: "row", alignItems: "center", gap: 8 },
  badge: { color: Colors.accent.primary, fontSize: 11, letterSpacing: 1 },
  cardBody: { color: Colors.gray, fontSize: 14, lineHeight: 22 },
  privacy: { flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 8 },
  footer: { gap: 16 },
  hint: { color: Colors.icon, textAlign: "center", fontSize: 12, lineHeight: 20 },
  skip: { minHeight: 44, alignItems: "center", justifyContent: "center" },
  skipText: { color: Colors.text.secondary, fontSize: 14 },
});
