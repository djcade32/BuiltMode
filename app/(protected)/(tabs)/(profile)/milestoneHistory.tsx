import { ActivityIndicator, FlatList, Pressable, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Feather } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { ThemedText } from "@/components/themed-text";
import MilestoneHistoryItem from "@/components/milestones/MilestoneHistoryItem";
import { useMilestoneHistory } from "@/hooks/user/useMilestoneHistory";
import { useMilestoneHistorySharing } from "@/hooks/user/useMilestoneHistorySharing";
import { useUserStore } from "@/stores/user-store";
import { Colors, Typography } from "@/constants/theme";

export default function MilestoneHistory() {
  const { user } = useUserStore();
  return user ? <History key={user.uid} uid={user.uid} /> : null;
}
function History({ uid }: { uid: string }) {
  const router = useRouter();
  const history = useMilestoneHistory(uid);
  const sharing = useMilestoneHistorySharing(uid);
  return <SafeAreaView style={styles.screen} edges={["top"]}>
    <View style={styles.header}>
      <Pressable onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="Back" hitSlop={12}>
        <Feather name="arrow-left" size={24} color={Colors.icon} />
      </Pressable>
      <ThemedText style={styles.headerTitle}>Milestone History</ThemedText>
    </View>
    <FlatList data={history.items} keyExtractor={(item) => item.id} contentContainerStyle={styles.content}
      ListHeaderComponent={<View style={styles.intro}>
        <ThemedText style={styles.title}>Built through consistency.</ThemedText>
        <ThemedText style={styles.muted}>A record of the commitments you’ve upheld. Visible only to you unless shared.</ThemedText>
        {history.isError && !history.isFetchNextPageError && <Pressable accessibilityRole="button" onPress={() => void history.refetch()}>
          <ThemedText style={styles.link}>Unable to load milestones. Tap to retry.</ThemedText>
        </Pressable>}
      </View>}
      renderItem={({ item }) => <MilestoneHistoryItem milestone={item} disabled={sharing.pending} onShare={sharing.open} />}
      ItemSeparatorComponent={() => <View style={{ height: 12 }} />}
      ListEmptyComponent={history.isPending ? <ActivityIndicator color={Colors.icon} accessibilityLabel="Loading milestones" />
        : !history.isError ? <ThemedText style={styles.muted}>Your earned milestones will appear here.</ThemedText> : null}
      onEndReachedThreshold={0.4}
      onEndReached={() => {
        if (history.hasNextPage && !history.isFetching && !history.isFetchNextPageError) void history.fetchNextPage();
      }}
      refreshing={history.isRefetching && !history.isFetchingNextPage} onRefresh={() => void history.refetch()}
      ListFooterComponent={<View style={styles.footer}>
        {history.isFetchingNextPage ? <ActivityIndicator color={Colors.icon} /> : history.isFetchNextPageError
          ? <Pressable accessibilityRole="button" onPress={() => void history.fetchNextPage()}>
            <ThemedText style={styles.link}>Unable to load more. Tap to retry.</ThemedText>
          </Pressable> : null}
      </View>} />
    {sharing.sheet}
  </SafeAreaView>;
}
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background.primary },
  header: { flexDirection: "row", alignItems: "center", gap: 18, paddingHorizontal: 24, height: 65,
    borderBottomWidth: 1, borderBottomColor: Colors.cardBorder },
  headerTitle: { fontSize: 18, fontFamily: Typography.family.primary.semibold },
  content: { padding: 24, paddingBottom: 40 },
  intro: { gap: 10, marginBottom: 24 },
  title: { fontSize: 24, lineHeight: 32, fontFamily: Typography.family.primary.bold },
  muted: { fontSize: 14, lineHeight: 21, color: Colors.icon },
  link: { fontSize: 13, color: Colors.accent.primary, paddingVertical: 10 },
  footer: { paddingTop: 20 },
});
