import CrewMemberGrid from "@/components/crews/CrewMemberGrid";
import CrewScreenHeader from "@/components/crews/CrewScreenHeader";
import CrewWeeklyChart from "@/components/crews/CrewWeeklyChart";
import ProgressRangeSelector from "@/components/progress/ProgressRangeSelector";
import { ThemedText } from "@/components/themed-text";
import { Colors, Typography } from "@/constants/theme";
import { crewQueryKeys } from "@/hooks/crews/useMyCrews";
import { useQuery } from "@/hooks/useQuery";
import { getCrewProgressView } from "@/lib/crews/progress";
import type { ProgressRange } from "@/lib/utils/progress";
import { getCrewErrorMessage, getCrewProgress } from "@/services/crew-service";
import { useUserStore } from "@/stores/user-store";
import type { CrewProgress } from "@builtmode/shared";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

/** How consistently the crew meets its weekly targets over time. Finished weeks only. */
export default function CrewProgressScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const crewId = id ?? "";
  const uid = useUserStore((state) => state.user?.uid ?? "");
  const [range, setRange] = useState<ProgressRange>("12W");
  // Only a pull shows the spinner. Tying it to background refetches leaves a gap on iOS.
  const [isPullRefreshing, setIsPullRefreshing] = useState(false);

  const { data: progress, isLoading, error, refetch } = useQuery({
    queryKey: crewQueryKeys.progress(crewId),
    queryFn: getCrewProgress,
    params: { crewId },
    enabled: !!crewId && !!uid,
  });

  const pullToRefresh = async () => {
    setIsPullRefreshing(true);
    await refetch();
    setIsPullRefreshing(false);
  };

  const renderProgress = (progress: CrewProgress) => {
    const view = getCrewProgressView(progress, range);
    return (
      <>
        <ProgressRangeSelector value={range} onChange={setRange} />
        <View style={styles.totals}>
          <View style={styles.total}>
            <ThemedText style={[styles.number, styles.gold]}>
              {view.targetsMetPercent === null ? "–" : `${view.targetsMetPercent}%`}
            </ThemedText>
            <ThemedText style={styles.caption}>Weekly targets met</ThemedText>
          </View>
          <View style={styles.total}>
            <View style={styles.numberRow}>
              <ThemedText style={styles.number}>{view.fullCrewWeeks}</ThemedText>
              <ThemedText style={styles.caption}>of {view.countedWeeks}</ThemedText>
            </View>
            <ThemedText style={styles.caption}>Full-crew weeks</ThemedText>
          </View>
        </View>
        {/* Keyed by range so a tapped bar or cell resets when the range changes. */}
        <CrewWeeklyChart key={`chart-${range}`} unit={view.unit} bars={view.bars} />
        <CrewMemberGrid
          key={`grid-${range}`}
          unit={view.unit}
          rows={view.rows}
          bars={view.bars}
          visibleColumns={view.visibleColumns}
        />
        <ThemedText style={styles.footnote}>
          Deload and practice weeks aren&apos;t counted. This week appears once it&apos;s finished.
        </ThemedText>
      </>
    );
  };

  const renderContent = () => {
    if (isLoading) return <ActivityIndicator accessibilityLabel="Loading progress" color={Colors.icon} style={styles.loading} />;
    if (error || !progress) {
      return <ThemedText style={styles.message}>{getCrewErrorMessage(error, "This crew is no longer available.")}</ThemedText>;
    }
    if (progress.weeks.length === 0) {
      return <ThemedText style={styles.message}>Your crew&apos;s first week will show up here once it&apos;s finished.</ThemedText>;
    }
    return renderProgress(progress);
  };

  return (
    <SafeAreaView style={styles.screen} edges={["top"]}>
      <CrewScreenHeader title="PROGRESS" subtitle={progress?.name} />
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
  content: { paddingHorizontal: 24, paddingTop: 20, paddingBottom: 48, gap: 16 },
  loading: { paddingVertical: 48 },
  message: { paddingVertical: 48, fontSize: 14, color: Colors.text.secondary, textAlign: "center" },
  totals: { flexDirection: "row", gap: 12 },
  total: {
    flex: 1,
    backgroundColor: Colors.background.secondary,
    borderColor: Colors.cardBorder,
    borderWidth: 1,
    borderRadius: 12,
    padding: 16,
    gap: 4,
  },
  numberRow: { flexDirection: "row", alignItems: "baseline", gap: 6 },
  number: { fontSize: 26, lineHeight: 32, fontFamily: Typography.family.secondary.bold },
  gold: { color: Colors.accent.primary },
  caption: { fontSize: 13, color: Colors.text.secondary },
  footnote: { fontSize: 11, color: Colors.icon, textAlign: "center" },
});
