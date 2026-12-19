import { PledgeWeekBar } from "@/components/crews/PledgeCard";
import { ThemedText } from "@/components/themed-text";
import { Colors, Typography } from "@/constants/theme";
import { useQuery } from "@/hooks/useQuery";
import { getPledgeStage } from "@/lib/crews/pledges";
import { getWorkoutPledges } from "@/services/crew-service";
import { getPledgeExerciseNames } from "@builtmode/shared";
import { StyleSheet, View } from "react-native";

/** Progress on each pledge the workout counted toward. Hidden when there are none. */
export default function WorkoutPledgesSection({ sessionId }: { sessionId: string }) {
  const { data: workoutPledges } = useQuery({
    queryKey: ["workout-pledges"],
    queryFn: getWorkoutPledges,
    params: { sessionId },
  });
  if (!workoutPledges?.length) return null;

  return (
    <View style={styles.section}>
      <ThemedText style={styles.label}>PLEDGE PROGRESS</ThemedText>
      {workoutPledges.map(({ crewName, pledge }) => {
        const isKept = pledge.daysThisWeek >= pledge.timesPerWeek;
        return (
          <View key={pledge.pledgeId} style={styles.card}>
            <View style={styles.names}>
              <ThemedText style={styles.title}>{getPledgeExerciseNames(pledge.exercises)}</ThemedText>
              <ThemedText style={styles.meta} numberOfLines={1}>{crewName}</ThemedText>
            </View>
            <PledgeWeekBar pledge={pledge} />
            <View style={styles.footer}>
              <ThemedText style={[styles.meta, isKept && styles.kept]}>
                {isKept ? "Kept this week" : `${pledge.daysThisWeek} of ${pledge.timesPerWeek} this week`}
              </ThemedText>
              <ThemedText style={styles.meta}>{getPledgeStage(pledge)}</ThemedText>
            </View>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { paddingVertical: 32, paddingHorizontal: 24, gap: 16 },
  label: {
    fontSize: 12,
    fontFamily: Typography.family.primary.semibold,
    letterSpacing: 1.8,
    color: Colors.icon,
  },
  card: {
    gap: 12,
    padding: 24,
    backgroundColor: Colors.background.secondary,
    borderColor: Colors.cardBorder,
    borderWidth: 1,
    borderRadius: 16,
  },
  names: { gap: 4 },
  title: { fontSize: 16, fontFamily: Typography.family.primary.bold },
  meta: { flexShrink: 1, fontSize: 13, color: Colors.text.secondary },
  kept: { color: Colors.accent.primary, fontFamily: Typography.family.primary.semibold },
  footer: { flexDirection: "row", justifyContent: "space-between", gap: 12 },
});
