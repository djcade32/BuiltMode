import { ThemedText } from "@/components/themed-text";
import { Colors, Typography } from "@/constants/theme";
import { VersionPolicy } from "@/lib/app-version";
import { useState } from "react";
import { Linking, Modal, Pressable, ScrollView, StyleSheet, View } from "react-native";

export default function AppUpdateModal({ policy, required, onDismiss, onRetry }: {
  policy: VersionPolicy;
  required: boolean;
  onDismiss: () => void;
  onRetry: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const openStore = async () => {
    setError(null);
    try { await Linking.openURL(policy.storeUrl); }
    catch { setError("Unable to open the store. Please try again."); }
  };
  return (
    <Modal visible transparent animationType="fade" onRequestClose={required ? () => {} : onDismiss}>
      <View style={styles.backdrop} accessibilityViewIsModal>
        <View style={styles.card}>
          <ScrollView contentContainerStyle={styles.content}>
            <ThemedText style={styles.title}>{required ? "Update Required" : "Update Available"}</ThemedText>
            <ThemedText style={styles.copy}>{required
              ? "Please update BuiltMode to continue using the app."
              : "A new version of BuiltMode is ready. Update for the latest improvements and features."}</ThemedText>
            {policy.releaseNotes ? <ThemedText style={styles.copy}>{policy.releaseNotes}</ThemedText> : null}
            <ThemedText style={styles.copy}>Version {policy.latestVersion}</ThemedText>
            {error ? <ThemedText accessibilityRole="alert" style={styles.error}>{error}</ThemedText> : null}
            <Pressable accessibilityRole="button" style={styles.primary} onPress={openStore}>
              <ThemedText style={styles.primaryText}>Update Now</ThemedText>
            </Pressable>
            <Pressable accessibilityRole="button" style={styles.secondary} onPress={required ? onRetry : onDismiss}>
              <ThemedText style={styles.copy}>{required ? "Check Again" : "Maybe Later"}</ThemedText>
            </Pressable>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}
const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.8)", justifyContent: "center", padding: 24 },
  card: { backgroundColor: Colors.background.secondary, borderColor: Colors.cardBorder, borderWidth: 1,
    borderRadius: 20, maxHeight: "85%", maxWidth: 480, width: "100%", alignSelf: "center" },
  content: { padding: 24, gap: 16 },
  title: { fontSize: 24, textAlign: "center", fontFamily: Typography.family.primary.bold },
  copy: { color: Colors.text.secondary, textAlign: "center", fontSize: 15 },
  primary: { padding: 16, borderRadius: 12, backgroundColor: Colors.accent.primary },
  primaryText: { textAlign: "center", color: Colors.background.primary, fontFamily: Typography.family.primary.bold },
  secondary: { padding: 12 },
  error: { color: Colors.error, textAlign: "center" },
});
