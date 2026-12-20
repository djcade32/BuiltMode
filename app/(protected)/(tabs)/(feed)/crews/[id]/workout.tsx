import CrewScreenHeader from "@/components/crews/CrewScreenHeader";
import { ThemedText } from "@/components/themed-text";
import Avatar from "@/components/ui/Avatar";
import ThemedButton from "@/components/ui/ThemedButton";
import SupersetSummary from "@/components/workout/SupersetSummary";
import { Colors, Typography } from "@/constants/theme";
import { crewQueryKeys } from "@/hooks/crews/useMyCrews";
import { useStartCrewWorkout } from "@/hooks/crews/useStartCrewWorkout";
import { useQuery } from "@/hooks/useQuery";
import { getExerciseTarget } from "@/lib/crews/crewWorkout";
import dayjs from "@/lib/dayjs";
import { getWorkoutGroups } from "@/lib/utils/workoutGroups";
import { getCrewDetails, getCrewErrorMessage } from "@/services/crew-service";
import { useUserStore } from "@/stores/user-store";
import type { CrewDetails, CrewMemberDetails, CrewWorkout, Exercise } from "@builtmode/shared";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

/** This week's crew workout: what it is and who has finished it. Uses the same data as Crew Details. */
export default function CrewWorkoutScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const crewId = id ?? "";
  const router = useRouter();
  const uid = useUserStore((state) => state.user?.uid ?? "");
  const startCrewWorkout = useStartCrewWorkout(crewId);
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

  const crewWorkout = details?.crewWorkout;
  const isDone = crewWorkout?.completions.some((completion) => completion.uid === uid);
  const canChange = !!crewWorkout && details?.ownerUid === uid && !crewWorkout.isLocked;

  const renderExercise = (exercise: Exercise) => (
    <View key={exercise.id} style={styles.exercise}>
      <ThemedText style={styles.exerciseName}>{exercise.name}</ThemedText>
      <ThemedText style={styles.target}>{getExerciseTarget(exercise)}</ThemedText>
    </View>
  );

  const renderMember = (member: CrewMemberDetails, workout: CrewWorkout) => {
    const completion = workout.completions.find((item) => item.uid === member.uid);
    const name = member.uid === uid ? "You" : member.displayName;
    const status = completion ? dayjs(completion.completedAtMs).format("dddd") : "Not yet";
    const row = (
      <>
        <Avatar uid={member.uid} avatarUrl={member.avatarUrl} displayName={member.displayName} size={40} />
        <View style={styles.memberInfo}>
          <ThemedText style={styles.memberName} numberOfLines={1}>{name}</ThemedText>
          <ThemedText style={styles.meta}>{status}</ThemedText>
        </View>
      </>
    );
    if (!completion) return <View key={member.uid} style={styles.member}>{row}</View>;
    return (
      <TouchableOpacity
        key={member.uid}
        activeOpacity={0.8}
        style={styles.member}
        onPress={() => router.push(`/(protected)/(workoutHistoryDetails)/${completion.sessionId}`)}
        accessibilityRole="button"
        accessibilityLabel={`View workout, ${name}, finished ${status}`}
      >
        {row}
        <ThemedText style={styles.view}>VIEW</ThemedText>
      </TouchableOpacity>
    );
  };

  const renderWorkout = (details: CrewDetails, workout: CrewWorkout) => {
    const pickedBy = details.members.find((member) => member.uid === workout.pickedByUid);
    return (
      <>
        <View style={styles.titleBlock}>
          <ThemedText style={styles.title}>{workout.name}</ThemedText>
          <ThemedText style={styles.meta}>
            {pickedBy ? `Picked by ${pickedBy.uid === uid ? "you" : pickedBy.displayName} · ` : ""}Open through Sunday
          </ThemedText>
        </View>

        <View style={styles.section}>
          <ThemedText style={styles.sectionTitle}>THE WORKOUT</ThemedText>
          <View style={[styles.card, styles.exercises]}>
            {getWorkoutGroups(workout.exercises).map((group) => group.kind === "superset" ? (
              <SupersetSummary key={group.id} label={group.label} rounds={group.exercises[0].sets.length}>
                {group.exercises.map(renderExercise)}
              </SupersetSummary>
            ) : renderExercise(group.exercises[0]))}
          </View>
          <ThemedText style={styles.meta}>Use your own weights. You can adjust anything before you start.</ThemedText>
        </View>

        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <ThemedText style={styles.sectionTitle}>WHO&apos;S DONE IT</ThemedText>
            <ThemedText style={styles.view}>{workout.completions.length} OF {details.members.length}</ThemedText>
          </View>
          <View style={styles.card}>{details.members.map((member) => renderMember(member, workout))}</View>
        </View>
      </>
    );
  };

  const renderContent = () => {
    if (isLoading) return <ActivityIndicator accessibilityLabel="Loading workout" color={Colors.icon} style={styles.loading} />;
    if (error || !details) {
      return <ThemedText style={styles.message}>{getCrewErrorMessage(error, "This crew is no longer available.")}</ThemedText>;
    }
    if (!crewWorkout) return <ThemedText style={styles.message}>No workout has been picked for this week.</ThemedText>;
    return renderWorkout(details, crewWorkout);
  };

  const changeButton = canChange ? (
    <TouchableOpacity
      onPress={() => router.push(`/(protected)/(tabs)/(feed)/crews/${crewId}/pick-workout`)}
      accessibilityRole="button"
      accessibilityLabel="Change workout"
      hitSlop={12}
    >
      <ThemedText style={styles.view}>EDIT</ThemedText>
    </TouchableOpacity>
  ) : null;

  return (
    <SafeAreaView style={styles.screen} edges={["top"]}>
      <CrewScreenHeader title="CREW WORKOUT" subtitle={details?.name} right={changeButton} />
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={isPullRefreshing} onRefresh={pullToRefresh} tintColor={Colors.icon} />}
      >
        {renderContent()}
      </ScrollView>
      {crewWorkout && !isDone && (
        <View style={styles.footer}>
          <ThemedButton title="START WORKOUT" onPress={() => startCrewWorkout(crewWorkout)} />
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
  titleBlock: { gap: 4 },
  title: { fontSize: 22, fontFamily: Typography.family.primary.bold },
  meta: { fontSize: 13, color: Colors.text.secondary },
  section: { gap: 12 },
  sectionHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  sectionTitle: { fontFamily: Typography.family.primary.bold, fontSize: 14, letterSpacing: 0.35, color: Colors.icon },
  card: {
    backgroundColor: Colors.background.secondary,
    borderColor: Colors.cardBorder,
    borderWidth: 1,
    borderRadius: 12,
    overflow: "hidden",
  },
  exercises: { padding: 16, gap: 16 },
  exercise: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 12 },
  exerciseName: { flex: 1, fontSize: 15, fontFamily: Typography.family.primary.medium },
  target: { fontSize: 12, color: Colors.text.secondary, fontFamily: Typography.family.secondary.regular },
  member: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomColor: Colors.cardBorder,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  memberInfo: { flex: 1, gap: 2 },
  memberName: { fontSize: 15, fontFamily: Typography.family.primary.semibold },
  view: { fontSize: 12, letterSpacing: 0.6, color: Colors.accent.primary, fontFamily: Typography.family.primary.bold },
  footer: { paddingHorizontal: 24, paddingVertical: 12 },
});
