import OnboardingView from "@/components/onboarding/OnboardingView";
import { ThemedText } from "@/components/themed-text";
import ThemedButton from "@/components/ui/ThemedButton";
import { Border, Colors } from "@/constants/theme";
import { useShareInvite } from "@/hooks/user/useShareInvite";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useState } from "react";
import { ScrollView, StyleSheet, TouchableOpacity, View } from "react-native";
import LinearGradient from "react-native-linear-gradient";

// Shown after Mode Score creates the profile, because the invite link needs an existing account.
export default function InviteFriends() {
  const router = useRouter();
  const [hasShared, setHasShared] = useState(false);
  const { shareInvite, shareButtonRef, isSharing, canShare } = useShareInvite({
    source: "onboarding",
    message: "Train with me on BuiltMode and help keep me consistent!",
    dialogTitle: "Invite a friend",
    errorTitle: "Unable to share invite",
  });

  const handleInvite = async () => {
    if (await shareInvite()) setHasShared(true);
  };

  return (
    <OnboardingView showProgress={false}>
      <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
        <View>
          <ThemedText type="subtitle">TRAIN WITH{"\n"}YOUR PEOPLE</ThemedText>
          <LinearGradient
            colors={[Colors.background.primary, Colors.accent.primary]}
            start={{ x: 1, y: 0.5 }}
            end={{ x: 0, y: 0.5 }}
            style={styles.titleUnderline}
          />
          <ThemedText style={styles.description}>
            Friends see each other’s workouts and help each other stay consistent.
          </ThemedText>
        </View>

        <View style={styles.mainContent}>
          <View style={styles.card}>
            <Ionicons name="people-outline" size={32} color={Colors.accent.primary} />
            <ThemedText type="defaultSemiBold">Invite someone who will hold you to your standard.</ThemedText>
          </View>
        </View>

        <View style={styles.footer}>
          <ThemedText style={styles.hint}>You can invite friends anytime from your Profile.</ThemedText>
          <View ref={shareButtonRef} collapsable={false}>
            <ThemedButton
              title="INVITE A FRIEND"
              accessibilityLabel="Invite a friend"
              onPress={handleInvite}
              disabled={!canShare || isSharing}
            />
          </View>
          <TouchableOpacity
            accessibilityRole="button"
            style={styles.skip}
            onPress={() => router.replace("/(protected)/(tabs)")}
          >
            <ThemedText style={styles.skipText}>{hasShared ? "Continue" : "Not now"}</ThemedText>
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
  card: {
    padding: 20,
    gap: 16,
    borderRadius: Border.radius.md,
    backgroundColor: Colors.background.secondary,
    borderWidth: 1,
    borderColor: Colors.inputBorder,
  },
  footer: { gap: 16 },
  hint: { color: Colors.icon, textAlign: "center", fontSize: 12, lineHeight: 20 },
  skip: { minHeight: 44, alignItems: "center", justifyContent: "center" },
  skipText: { color: Colors.text.secondary, fontSize: 14 },
});
