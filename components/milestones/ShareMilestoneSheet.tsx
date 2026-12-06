import { Modal, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather } from "@expo/vector-icons";
import { ThemedText } from "@/components/themed-text";
import ThemedButton from "@/components/ui/ThemedButton";
import { Colors, Typography } from "@/constants/theme";
import { Milestone } from "@/packages/shared/src/schemas/milestone";
import MilestonePostCard from "./MilestonePostCard";

type Props = {
  milestone: Milestone;
  uid: string;
  displayName: string;
  username: string;
  avatarUrl: string | null;
  isPending: boolean;
  shared: boolean;
  error: string | null;
  onClose: () => void;
  onShare: () => void;
};

export default function ShareMilestoneSheet({
  milestone, uid, displayName, username, avatarUrl, isPending, shared, error, onClose, onShare,
}: Props) {
  const insets = useSafeAreaInsets();
  const handleClose = () => { if (!isPending) onClose(); };

  return (
    <Modal transparent animationType="slide" presentationStyle="overFullScreen" visible onRequestClose={handleClose}>
      <View style={styles.root}>
        <Pressable
          style={styles.backdrop}
          onPress={handleClose}
          disabled={isPending}
          accessibilityLabel="Close milestone preview"
        />
        <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 28) }]}>
          <View style={styles.handle} />
          <View style={styles.header}>
            <View style={styles.headerText}>
              <ThemedText style={styles.title}>{shared ? "Milestone shared" : "Share Milestone"}</ThemedText>
              <ThemedText style={styles.subtitle}>
                {shared
                  ? "Your accomplishment has been shared with your BuiltMode friends."
                  : "Share your accomplishment with your BuiltMode friends."}
              </ThemedText>
            </View>
            <Pressable onPress={handleClose} disabled={isPending} accessibilityRole="button" hitSlop={12} style={styles.closeButton}>
              <ThemedText style={styles.closeText}>CLOSE</ThemedText>
            </Pressable>
          </View>
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
            <ThemedText style={styles.label}>{shared ? "SHARED WITH FRIENDS" : "POST PREVIEW"}</ThemedText>
            <MilestonePostCard
              uid={uid}
              avatarUrl={avatarUrl}
              displayName={displayName}
              username={username}
              timeLabel="Just now"
              threshold={milestone.threshold}
              milestoneType={milestone.type}
            />
            <View style={styles.privacyNote}>
              <Feather name="lock" size={12} color={Colors.icon} />
              <ThemedText style={styles.privacyText}>Visible to friends only</ThemedText>
            </View>
            {error ? <ThemedText accessibilityRole="alert" style={styles.error}>{error}</ThemedText> : null}
          </ScrollView>
          <View style={styles.actions}>
            <ThemedButton
              title={shared ? "DONE" : isPending ? "SHARING…" : "SHARE TO FEED"}
              onPress={shared ? handleClose : onShare}
              disabled={isPending}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: "flex-end" },
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: "rgba(0,0,0,0.45)" },
  sheet: {
    minHeight: "72%",
    maxHeight: "86%",
    backgroundColor: Colors.background.primary,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingTop: 12,
    paddingHorizontal: 20,
    borderTopWidth: 1,
    borderColor: Colors.inputBorder,
  },
  handle: {
    width: 42, height: 4, borderRadius: 999, backgroundColor: Colors.inputBorder,
    alignSelf: "center", marginBottom: 18,
  },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 22, gap: 16 },
  headerText: { flex: 1 },
  title: { fontSize: 20, lineHeight: 26, fontFamily: Typography.family.primary.bold, color: Colors.text.primary },
  subtitle: { marginTop: 8, fontSize: 14, lineHeight: 20, color: Colors.icon, fontFamily: Typography.family.primary.regular },
  closeButton: { width: 54, alignItems: "flex-end" },
  closeText: { color: Colors.accent.primary, fontSize: Typography.size.xs, textAlign: "right" },
  content: { gap: 16, paddingBottom: 16 },
  label: { color: Colors.icon, fontSize: 11, letterSpacing: 1.5, fontFamily: Typography.family.primary.semibold },
  privacyNote: { flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 6 },
  privacyText: { color: Colors.icon, fontSize: 12 },
  actions: { paddingTop: 16 },
  error: { color: Colors.error, fontSize: 13 },
});
