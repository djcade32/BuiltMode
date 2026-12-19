import CrewScreenHeader from "@/components/crews/CrewScreenHeader";
import PledgeCard from "@/components/crews/PledgeCard";
import { ThemedText } from "@/components/themed-text";
import Avatar from "@/components/ui/Avatar";
import ThemedButton from "@/components/ui/ThemedButton";
import { Colors, Typography } from "@/constants/theme";
import { crewQueryKeys } from "@/hooks/crews/useMyCrews";
import { useQuery } from "@/hooks/useQuery";
import { endPledge, getCrewDetails, getCrewErrorMessage } from "@/services/crew-service";
import { useUserStore } from "@/stores/user-store";
import type { CrewDetails, CrewPledge } from "@builtmode/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { ReactNode, useState } from "react";
import { ActivityIndicator, Alert, RefreshControl, ScrollView, StyleSheet, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

/** Everyone's pledges to the crew. Uses the same data as Crew Details. */
export default function CrewPledgesScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const crewId = id ?? "";
  const router = useRouter();
  const queryClient = useQueryClient();
  const uid = useUserStore((state) => state.user?.uid ?? "");
  // Only a pull shows the spinner. Tying it to background refetches leaves a gap on iOS.
  const [isPullRefreshing, setIsPullRefreshing] = useState(false);

  const { data: details, isLoading, error, refetch } = useQuery({
    queryKey: crewQueryKeys.details(crewId),
    queryFn: getCrewDetails,
    params: { crewId },
    enabled: !!crewId && !!uid,
  });

  const end = useMutation({
    mutationFn: () => endPledge({ crewId }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: crewQueryKeys.details(crewId) }),
    onError: (failure) => Alert.alert("Couldn't end pledge", getCrewErrorMessage(failure)),
  });

  const pullToRefresh = async () => {
    setIsPullRefreshing(true);
    await refetch();
    setIsPullRefreshing(false);
  };

  const pledges = details?.pledges ?? [];
  const active = pledges.filter((pledge) => !pledge.isFinished);
  const own = active.find((pledge) => pledge.uid === uid);
  const others = active.filter((pledge) => pledge.uid !== uid);
  const finished = pledges.filter((pledge) => pledge.isFinished);

  const confirmEnd = (hasStarted: boolean) => {
    Alert.alert(
      hasStarted ? "End your pledge early?" : "Cancel your pledge?",
      hasStarted
        ? "It'll be removed for the whole crew, along with its progress."
        : "It'll be removed for the whole crew. You can make a new one anytime.",
      [
        { text: "Keep Pledge", style: "cancel" },
        { text: hasStarted ? "End Pledge" : "Cancel Pledge", style: "destructive", onPress: () => end.mutate() },
      ],
    );
  };

  const renderPledge = (pledge: CrewPledge, members: CrewDetails["members"]) => {
    const member = members.find((item) => item.uid === pledge.uid);
    const name = pledge.uid === uid ? "You" : member?.displayName ?? "BuiltMode member";
    return (
      <PledgeCard
        key={pledge.pledgeId}
        pledge={pledge}
        header={
          <View style={styles.member}>
            <Avatar uid={pledge.uid} avatarUrl={member?.avatarUrl} displayName={member?.displayName} size={32} />
            <ThemedText style={styles.name} numberOfLines={1}>{name}</ThemedText>
          </View>
        }
      />
    );
  };

  const renderSection = (title: string, content: ReactNode) => (
    <View style={styles.section}>
      <ThemedText style={styles.sectionTitle}>{title}</ThemedText>
      {content}
    </View>
  );

  const renderOwn = () => {
    if (!own) {
      return (
        <ThemedText style={styles.text}>
          Promise your crew something you&apos;ll do each week. BuiltMode keeps track from the workouts you log.
        </ThemedText>
      );
    }
    const hasStarted = own.weekNumber > 0;
    return (
      <>
        <PledgeCard isOwn pledge={own} header={null} />
        <TouchableOpacity
          onPress={() => confirmEnd(hasStarted)}
          disabled={end.isPending}
          accessibilityRole="button"
          hitSlop={8}
          style={styles.end}
        >
          <ThemedText style={styles.endText}>{hasStarted ? "End early" : "Cancel pledge"}</ThemedText>
        </TouchableOpacity>
      </>
    );
  };

  const renderContent = () => {
    if (isLoading) return <ActivityIndicator accessibilityLabel="Loading pledges" color={Colors.icon} style={styles.loading} />;
    if (error || !details) {
      return <ThemedText style={styles.message}>{getCrewErrorMessage(error, "This crew is no longer available.")}</ThemedText>;
    }
    return (
      <>
        {renderSection("YOUR PLEDGE", renderOwn())}
        {others.length > 0 && renderSection("YOUR CREW", others.map((pledge) => renderPledge(pledge, details.members)))}
        {finished.length > 0 && renderSection("FINISHED", finished.map((pledge) => renderPledge(pledge, details.members)))}
      </>
    );
  };

  return (
    <SafeAreaView style={styles.screen} edges={["top"]}>
      <CrewScreenHeader title="PLEDGES" subtitle={details?.name} />
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={isPullRefreshing} onRefresh={pullToRefresh} tintColor={Colors.icon} />}
      >
        {renderContent()}
      </ScrollView>
      {details && !own && (
        <View style={styles.footer}>
          <ThemedButton
            title="MAKE A PLEDGE"
            onPress={() => router.push(`/(protected)/(tabs)/(feed)/crews/${crewId}/make-pledge`)}
          />
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background.primary },
  content: { paddingHorizontal: 24, paddingTop: 20, paddingBottom: 32, gap: 24 },
  loading: { paddingVertical: 48 },
  message: { paddingVertical: 48, fontSize: 14, color: Colors.text.secondary, textAlign: "center" },
  section: { gap: 12 },
  sectionTitle: { fontFamily: Typography.family.primary.bold, fontSize: 14, letterSpacing: 0.35, color: Colors.icon },
  text: { fontSize: 14, lineHeight: 20, color: Colors.text.secondary },
  member: { flexDirection: "row", alignItems: "center", gap: 10 },
  name: { flex: 1, fontSize: 14, fontFamily: Typography.family.primary.semibold },
  end: { alignSelf: "center", paddingVertical: 4 },
  endText: { fontSize: 13, color: Colors.text.secondary },
  footer: { paddingHorizontal: 24, paddingVertical: 12 },
});
