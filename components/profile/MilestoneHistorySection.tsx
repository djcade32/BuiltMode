import MilestoneHistoryItem from "@/components/milestones/MilestoneHistoryItem";
import { ThemedText } from "@/components/themed-text";
import { Colors, Typography } from "@/constants/theme";
import { useMilestoneHistory } from "@/hooks/user/useMilestoneHistory";
import { useMilestoneHistorySharing } from "@/hooks/user/useMilestoneHistorySharing";
import { useUserStore } from "@/stores/user-store";
import { Feather } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";

export default function MilestoneHistorySection() {
  const { user } = useUserStore();
  return user ? <HistorySection key={user.uid} uid={user.uid} /> : null;
}
function HistorySection({ uid }: { uid: string }) {
  const router = useRouter();
  const history = useMilestoneHistory(uid, 2);
  const sharing = useMilestoneHistorySharing(uid);
  if (!history.isPending && !history.isError && !history.items.length) return null;
  return (
    <View style={styles.section}>
      <View style={styles.header}>
        <ThemedText style={styles.title}>MILESTONES</ThemedText>
        {!!history.items.length && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="View all milestones"
            hitSlop={10}
            style={styles.link}
            onPress={() => router.push("/(protected)/(tabs)/(profile)/milestoneHistory")}
          >
            <ThemedText style={styles.linkText}>VIEW ALL</ThemedText>
            <Feather name="arrow-right" size={9} color={Colors.icon} />
          </Pressable>
        )}
      </View>
      {history.isPending && <ActivityIndicator color={Colors.icon} accessibilityLabel="Loading milestones" />}
      {history.isError && (
        <Pressable accessibilityRole="button" onPress={() => void history.refetch()}>
          <ThemedText style={styles.error}>Unable to load milestones. Tap to retry.</ThemedText>
        </Pressable>
      )}
      {history.items.slice(0, 2).map((milestone) => (
        <MilestoneHistoryItem
          key={milestone.id}
          milestone={milestone}
          disabled={sharing.pending}
          onShare={sharing.open}
        />
      ))}
      {sharing.sheet}
    </View>
  );
}
const styles = StyleSheet.create({
  section: { marginTop: 6, gap: 12 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  title: {
    fontFamily: Typography.family.secondary.semibold,
    fontSize: 9,
    letterSpacing: 1.98,
    color: Colors.icon,
  },
  link: { flexDirection: "row", alignItems: "center", gap: 4 },
  linkText: {
    fontFamily: Typography.family.secondary.semibold,
    fontSize: 9,
    letterSpacing: 1.98,
    color: Colors.icon,
  },
  error: { color: Colors.icon, fontSize: 13, paddingVertical: 12 },
});
