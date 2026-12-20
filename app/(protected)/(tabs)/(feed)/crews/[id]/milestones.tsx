import CrewMilestoneInfoSheet from "@/components/crews/CrewMilestoneInfoSheet";
import CrewScreenHeader, { crewHeaderStyles } from "@/components/crews/CrewScreenHeader";
import { ThemedText } from "@/components/themed-text";
import Progressbar from "@/components/ui/Progressbar";
import { Colors, Typography } from "@/constants/theme";
import { crewQueryKeys } from "@/hooks/crews/useMyCrews";
import { useQuery } from "@/hooks/useQuery";
import { getCrewMilestoneIcon, getNextCrewMilestones, NextCrewMilestone } from "@/lib/crews/milestones";
import dayjs from "@/lib/dayjs";
import { getCrewDetails, getCrewErrorMessage } from "@/services/crew-service";
import { useUserStore } from "@/stores/user-store";
import { getCrewMilestoneTitle } from "@builtmode/shared";
import type { CrewDetails, CrewMilestone } from "@builtmode/shared";
import { FontAwesome6 } from "@expo/vector-icons";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

/** What the crew is working toward and has earned. Uses the same data as Crew Details. */
export default function CrewMilestonesScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const crewId = id ?? "";
  const uid = useUserStore((state) => state.user?.uid ?? "");
  const [isInfoOpen, setIsInfoOpen] = useState(false);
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

  const renderNext = ({ type, title, current, threshold, remaining }: NextCrewMilestone) => (
    <View
      key={type}
      style={[styles.card, styles.nextCard]}
      accessible
      accessibilityLabel={`${title}, ${current} of ${threshold}, ${remaining}`}
    >
      <View style={styles.row}>
        <View style={styles.icon}>
          <FontAwesome6 name={getCrewMilestoneIcon(type)} size={16} color={Colors.accent.primary} />
        </View>
        <View style={styles.info}>
          <ThemedText style={styles.name}>{title}</ThemedText>
          <ThemedText style={styles.note}>{remaining}</ThemedText>
        </View>
        <ThemedText style={styles.count}>
          <ThemedText style={[styles.count, styles.gold]}>{current}</ThemedText> / {threshold}
        </ThemedText>
      </View>
      <Progressbar percentage={(current / threshold) * 100} height={6} />
    </View>
  );

  const renderEarned = (milestone: CrewMilestone) => (
    // A new streak can earn the same milestone again, so the week is part of the key.
    <View key={`${milestone.type}-${milestone.threshold}-${milestone.weekId}`} style={[styles.row, styles.earnedRow]}>
      <FontAwesome6
        name={getCrewMilestoneIcon(milestone.type)}
        size={16}
        color={Colors.accent.primary}
        style={styles.earnedIcon}
      />
      <ThemedText style={[styles.name, styles.info]}>{getCrewMilestoneTitle(milestone)}</ThemedText>
      <ThemedText style={styles.note}>{dayjs(milestone.earnedAtMs).format("MMM D, YYYY")}</ThemedText>
    </View>
  );

  const renderMilestones = (details: CrewDetails) => {
    const next = getNextCrewMilestones(details);
    const { earned } = details.milestones;
    return (
      <>
        {next.length > 0 && (
          <View style={styles.section}>
            <ThemedText style={styles.sectionTitle}>NEXT UP</ThemedText>
            {next.map(renderNext)}
          </View>
        )}
        <View style={styles.section}>
          <ThemedText style={styles.sectionTitle}>EARNED</ThemedText>
          {earned.length > 0 ? (
            <View style={styles.card}>{[...earned].reverse().map(renderEarned)}</View>
          ) : (
            <ThemedText style={styles.note}>Your crew&apos;s first milestone will show up here.</ThemedText>
          )}
        </View>
        <ThemedText style={styles.footnote}>Milestones update once everyone&apos;s week is finished.</ThemedText>
      </>
    );
  };

  const renderContent = () => {
    if (isLoading) return <ActivityIndicator accessibilityLabel="Loading milestones" color={Colors.icon} style={styles.loading} />;
    if (error || !details) {
      return <ThemedText style={styles.error}>{getCrewErrorMessage(error, "This crew is no longer available.")}</ThemedText>;
    }
    return renderMilestones(details);
  };

  const infoButton = (
    <TouchableOpacity
      activeOpacity={0.8}
      style={crewHeaderStyles.iconContainer}
      onPress={() => setIsInfoOpen(true)}
      accessibilityRole="button"
      accessibilityLabel="How milestones work"
    >
      <FontAwesome6 name="circle-info" size={16} color={Colors.gray} />
    </TouchableOpacity>
  );

  return (
    <SafeAreaView style={styles.screen} edges={["top"]}>
      <CrewScreenHeader title="MILESTONES" subtitle={details?.name} right={infoButton} />
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={isPullRefreshing} onRefresh={pullToRefresh} tintColor={Colors.icon} />}
      >
        {renderContent()}
      </ScrollView>
      {isInfoOpen && <CrewMilestoneInfoSheet onClose={() => setIsInfoOpen(false)} />}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background.primary },
  content: { paddingHorizontal: 24, paddingTop: 20, paddingBottom: 48, gap: 24 },
  loading: { paddingVertical: 48 },
  error: { paddingVertical: 48, fontSize: 14, color: Colors.text.secondary, textAlign: "center" },
  section: { gap: 12 },
  sectionTitle: { fontFamily: Typography.family.primary.bold, fontSize: 14, letterSpacing: 0.35, color: Colors.icon },
  card: {
    backgroundColor: Colors.background.secondary,
    borderColor: Colors.cardBorder,
    borderWidth: 1,
    borderRadius: 12,
    overflow: "hidden",
  },
  nextCard: { padding: 16, gap: 14 },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  icon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: "rgba(211, 174, 75, 0.14)",
    justifyContent: "center",
    alignItems: "center",
  },
  info: { flex: 1, gap: 4 },
  name: { fontSize: 15, fontFamily: Typography.family.primary.semibold },
  note: { fontSize: 13, color: Colors.text.secondary },
  count: { fontSize: 15, color: Colors.text.secondary, fontFamily: Typography.family.secondary.bold },
  gold: { color: Colors.accent.primary },
  earnedRow: {
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomColor: Colors.cardBorder,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  earnedIcon: { width: 24, textAlign: "center" },
  footnote: { fontSize: 11, color: Colors.icon, textAlign: "center" },
});
