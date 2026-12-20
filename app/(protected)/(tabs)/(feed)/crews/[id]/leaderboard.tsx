import CrewScreenHeader from "@/components/crews/CrewScreenHeader";
import { ThemedText } from "@/components/themed-text";
import Avatar from "@/components/ui/Avatar";
import { Border, Colors, Typography } from "@/constants/theme";
import { crewQueryKeys } from "@/hooks/crews/useMyCrews";
import { useQuery } from "@/hooks/useQuery";
import { getCrewLeaderboard } from "@/lib/crews/leaderboard";
import { getCrewDetails, getCrewErrorMessage } from "@/services/crew-service";
import { useUserStore } from "@/stores/user-store";
import type { CrewMemberDetails } from "@builtmode/shared";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

const formatStreak = (weeks: number) => (weeks > 0 ? `${weeks}-week streak` : "No current streak");

/** The crew's members ranked by Mode Score. Uses the same data as Crew Details. */
export default function CrewLeaderboardScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const crewId = id ?? "";
  const router = useRouter();
  const uid = useUserStore((state) => state.user?.uid ?? "");
  // Only a pull shows the spinner. Tying it to background refetches leaves a gap on iOS.
  const [isPullRefreshing, setIsPullRefreshing] = useState(false);

  const { data: details, isLoading, error, refetch } = useQuery({
    queryKey: crewQueryKeys.details(crewId),
    queryFn: getCrewDetails,
    params: { crewId },
    enabled: !!crewId && !!uid,
  });

  const pullToRefresh = async () => {
    setIsPullRefreshing(true);
    await refetch();
    setIsPullRefreshing(false);
  };

  const openProfile = (memberUid: string) =>
    router.push(memberUid === uid ? "/(profile)/profile" : `/(friendProfile)/${memberUid}`);

  const renderRow = (member: CrewMemberDetails, rank?: number) => {
    const isViewer = member.uid === uid;
    const note = rank ? formatStreak(member.streakWeeks) : "Practice week";
    const label = rank
      ? `Rank ${rank}, ${member.displayName}, Mode Score ${member.modeScore}, ${note}`
      : `${member.displayName}, not ranked yet, ${note}`;
    return (
      <TouchableOpacity
        key={member.uid}
        activeOpacity={0.8}
        style={[styles.row, isViewer && styles.viewerRow]}
        onPress={() => openProfile(member.uid)}
        accessibilityRole="button"
        accessibilityLabel={label}
      >
        <ThemedText style={[styles.rank, rank === 1 && styles.first]}>{rank ?? "–"}</ThemedText>
        <Avatar uid={member.uid} avatarUrl={member.avatarUrl} displayName={member.displayName} size={40} />
        <View style={styles.info}>
          <View style={styles.nameRow}>
            <ThemedText style={styles.name} numberOfLines={1}>{member.displayName}</ThemedText>
            {isViewer && <ThemedText style={[styles.tag, styles.viewerTag]}>YOU</ThemedText>}
            {member.isDeloadWeek && <ThemedText style={[styles.tag, styles.deloadTag]}>DELOAD</ThemedText>}
          </View>
          <ThemedText style={styles.note}>{note}</ThemedText>
        </View>
        {rank && <ThemedText style={[styles.score, rank === 1 && styles.first]}>{member.modeScore}</ThemedText>}
      </TouchableOpacity>
    );
  };

  const renderContent = () => {
    if (isLoading) return <ActivityIndicator accessibilityLabel="Loading leaderboard" color={Colors.icon} style={styles.loading} />;
    if (error || !details) {
      return <ThemedText style={styles.error}>{getCrewErrorMessage(error, "This crew is no longer available.")}</ThemedText>;
    }
    const { ranked, unranked } = getCrewLeaderboard(details.members);
    return (
      <>
        {ranked.length > 0 && (
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <ThemedText style={styles.sectionTitle}>RANKED</ThemedText>
              <ThemedText style={styles.sectionTitle}>MODE SCORE</ThemedText>
            </View>
            <View style={styles.card}>{ranked.map(({ member, rank }) => renderRow(member, rank))}</View>
          </View>
        )}
        {unranked.length > 0 && (
          <View style={styles.section}>
            <ThemedText style={styles.sectionTitle}>NOT RANKED YET</ThemedText>
            <View style={styles.card}>{unranked.map((member) => renderRow(member))}</View>
          </View>
        )}
        <ThemedText style={styles.footnote}>
          Mode Score reflects how consistently each member meets their own weekly target.
        </ThemedText>
      </>
    );
  };

  return (
    <SafeAreaView style={styles.screen} edges={["top"]}>
      <CrewScreenHeader title="LEADERBOARD" subtitle={details?.name} />
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={isPullRefreshing} onRefresh={pullToRefresh} tintColor={Colors.icon} />}
      >
        {renderContent()}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background.primary },
  content: { paddingHorizontal: 24, paddingTop: 20, paddingBottom: 48, gap: 24 },
  loading: { paddingVertical: 48 },
  error: { paddingVertical: 48, fontSize: 14, color: Colors.text.secondary, textAlign: "center" },
  section: { gap: 12 },
  sectionHeader: { flexDirection: "row", justifyContent: "space-between" },
  sectionTitle: { fontFamily: Typography.family.primary.bold, fontSize: 14, letterSpacing: 0.35, color: Colors.icon },
  card: {
    backgroundColor: Colors.background.secondary,
    borderColor: Colors.cardBorder,
    borderWidth: 1,
    borderRadius: 12,
    overflow: "hidden",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomColor: Colors.cardBorder,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  viewerRow: { backgroundColor: "#c6a34a14" },
  rank: { width: 22, textAlign: "center", fontSize: 15, color: Colors.text.secondary, fontFamily: Typography.family.primary.bold },
  first: { color: Colors.accent.primary },
  info: { flex: 1, gap: 4 },
  nameRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  name: { flexShrink: 1, fontSize: 15, fontFamily: Typography.family.primary.semibold },
  note: { fontSize: 13, color: Colors.text.secondary },
  tag: {
    fontSize: 9,
    letterSpacing: 0.6,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: Border.radius.sm,
    overflow: "hidden",
    fontFamily: Typography.family.primary.bold,
  },
  viewerTag: { color: Colors.accent.primary, backgroundColor: "#c6a34a26" },
  deloadTag: { color: Colors.accent.secondary, backgroundColor: "#4a6c8c33" },
  score: { fontSize: 22, lineHeight: 28, fontFamily: Typography.family.secondary.bold },
  footnote: { fontSize: 11, color: Colors.icon, textAlign: "center" },
});
