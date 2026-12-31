import BreakdownRow from "@/components/progress/BreakdownRow";
import { ThemedText } from "@/components/themed-text";
import { Colors, Typography } from "@/constants/theme";
import { useMusclesTrained } from "@/hooks/progress/useMusclesTrained";
import type { ProgressRange } from "@/lib/utils/progress";
import { firstLetterToUpperCase } from "@/lib/utils/string";
import { MaterialIcons } from "@expo/vector-icons";
import { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";

/** Muscles listed before "Show all" is tapped. */
const COLLAPSED_ROWS = 6;

/** How many workouts in the range trained each muscle. Informational only, never a judgement. */
export default function MusclesTrainedCard({ range }: { range: ProgressRange }) {
  const { data: muscles, isPending, isError, refetch } = useMusclesTrained(range);
  const [showAll, setShowAll] = useState(false);

  const renderContent = () => {
    if (isPending) return <ActivityIndicator color={Colors.icon} accessibilityLabel="Loading muscles trained" />;
    if (isError) {
      return (
        <Pressable accessibilityRole="button" onPress={() => void refetch()}>
          <ThemedText style={styles.muted}>Unable to load your muscles trained. Tap to retry.</ThemedText>
        </Pressable>
      );
    }
    if (!muscles.length) return <ThemedText style={styles.muted}>No muscles trained in this range yet.</ThemedText>;

    // Bars are scaled to the most trained muscle so the top bar is always full width.
    const maxCount = muscles[0].workoutCount;
    return (
      <>
        {muscles.slice(0, showAll ? undefined : COLLAPSED_ROWS).map(({ muscle, workoutCount }) => {
          const label = firstLetterToUpperCase(muscle);
          const detail = `${workoutCount} ${workoutCount === 1 ? "workout" : "workouts"}`;
          return (
            <BreakdownRow
              key={muscle}
              label={label}
              detail={detail}
              fill={workoutCount / maxCount}
              accessibilityLabel={`${label}: ${detail}`}
            />
          );
        })}
        {muscles.length > COLLAPSED_ROWS ? (
          <Pressable accessibilityRole="button" onPress={() => setShowAll(!showAll)} style={styles.toggle}>
            <ThemedText style={styles.toggleText}>{showAll ? "Show less" : `Show all ${muscles.length}`}</ThemedText>
            <MaterialIcons name={showAll ? "expand-less" : "expand-more"} size={18} color={Colors.accent.primary} />
          </Pressable>
        ) : null}
      </>
    );
  };

  return (
    <View style={styles.card}>
      <View style={styles.headerText}>
        <ThemedText style={styles.title}>Muscles Trained</ThemedText>
        <ThemedText style={styles.subtitle}>Workouts that trained each muscle</ThemedText>
      </View>
      {renderContent()}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: Colors.background.secondary,
    borderColor: Colors.cardBorder,
    borderWidth: 1,
    borderRadius: 12,
    padding: 20,
    gap: 14,
  },
  headerText: { gap: 2 },
  title: { fontFamily: Typography.family.primary.bold, fontSize: 17 },
  subtitle: { fontSize: 12, color: Colors.text.secondary },
  muted: { color: Colors.text.secondary, fontSize: 13 },
  // The negative margins keep a 44pt tap target without adding empty space to the card.
  toggle: {
    minHeight: 44,
    marginTop: -4,
    marginBottom: -12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
  },
  toggleText: { fontSize: 13, fontFamily: Typography.family.primary.semibold, color: Colors.accent.primary },
});
