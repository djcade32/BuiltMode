import CrewLinkRow from "@/components/crews/CrewLinkRow";
import { ThemedText } from "@/components/themed-text";
import ThemedButton from "@/components/ui/ThemedButton";
import { Colors, Typography } from "@/constants/theme";
import type { CrewDetails } from "@builtmode/shared";
import { FontAwesome6 } from "@expo/vector-icons";
import { StyleSheet, TouchableOpacity, View } from "react-native";

type Props = {
  details: CrewDetails;
  viewerUid: string;
  onOpen: () => void;
  onPick: () => void;
  onStart: () => void;
};

/** This week's crew workout on Crew Details. Until one is picked, only the owner sees anything. */
export default function CrewWorkoutCard({ details, viewerUid, onOpen, onPick, onStart }: Props) {
  const { crewWorkout, members, ownerUid } = details;
  if (!crewWorkout) {
    if (viewerUid !== ownerUid) return null;
    return (
      <CrewLinkRow
        icon="dumbbell"
        title="Crew Workout"
        subtitle="Pick this week's workout"
        onPress={onPick}
      />
    );
  }

  const { name, exercises, completions } = crewWorkout;
  const isDone = completions.some((completion) => completion.uid === viewerUid);
  const exerciseCount = `${exercises.length} ${exercises.length === 1 ? "exercise" : "exercises"}`;
  const doneCount = `${completions.length} of ${members.length} done`;

  return (
    <View style={styles.card}>
      <TouchableOpacity
        activeOpacity={0.8}
        style={styles.main}
        onPress={onOpen}
        accessibilityRole="button"
        accessibilityLabel={`Crew workout, ${name}, ${exerciseCount}, ${doneCount}`}
      >
        <View style={styles.headerRow}>
          <ThemedText style={[styles.label, styles.gold]}>CREW WORKOUT</ThemedText>
          <ThemedText style={styles.label}>THIS WEEK</ThemedText>
        </View>
        <View style={styles.row}>
          <View style={styles.info}>
            <ThemedText style={styles.name} numberOfLines={2}>{name}</ThemedText>
            <ThemedText style={styles.meta}>{exerciseCount} · {doneCount}</ThemedText>
          </View>
          <FontAwesome6 name="chevron-right" size={14} color={Colors.icon} />
        </View>
      </TouchableOpacity>
      {isDone ? (
        <View style={styles.done}>
          <FontAwesome6 name="circle-check" size={16} color={Colors.accent.primary} />
          <ThemedText style={styles.doneText}>You finished it</ThemedText>
        </View>
      ) : (
        <ThemedButton title="START WORKOUT" fontSize={14} onPress={onStart} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: 16,
    padding: 20,
    backgroundColor: Colors.background.secondary,
    borderColor: "rgba(198, 163, 74, 0.4)",
    borderWidth: 1,
    borderRadius: 12,
  },
  main: { gap: 12 },
  headerRow: { flexDirection: "row", justifyContent: "space-between" },
  label: { fontSize: 11, letterSpacing: 0.5, color: Colors.icon, fontFamily: Typography.family.primary.bold },
  gold: { color: Colors.accent.primary },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  info: { flex: 1, gap: 4 },
  name: { fontSize: 18, fontFamily: Typography.family.primary.bold },
  meta: { fontSize: 13, color: Colors.text.secondary },
  done: { flexDirection: "row", alignItems: "center", gap: 8 },
  doneText: { fontSize: 13, color: Colors.accent.primary, fontFamily: Typography.family.primary.semibold },
});
