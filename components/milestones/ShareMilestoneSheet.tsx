import { BottomSheetScrollView } from "@gorhom/bottom-sheet";
import { useRef } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather } from "@expo/vector-icons";
import { ThemedText } from "@/components/themed-text";
import AppBottomSheet, { AppBottomSheetRef } from "@/components/ui/AppBottomSheet";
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
  const sheetRef = useRef<AppBottomSheetRef>(null);
  const handleClose = () => { if (!isPending) sheetRef.current?.dismiss(); };

  return (
    // The sheet can't be closed while the share is in progress.
    <AppBottomSheet ref={sheetRef} onClose={onClose} height="72%" dismissible={!isPending}>
      <View style={[styles.container, { paddingBottom: Math.max(insets.bottom, 28) }]}>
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
        <BottomSheetScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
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
        </BottomSheetScrollView>
        <View style={styles.actions}>
          <ThemedButton
            title={shared ? "DONE" : isPending ? "SHARING…" : "SHARE TO FEED"}
            onPress={shared ? handleClose : onShare}
            disabled={isPending}
          />
        </View>
      </View>
    </AppBottomSheet>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, paddingTop: 6, paddingHorizontal: 20 },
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
