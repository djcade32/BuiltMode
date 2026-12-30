import { ThemedText } from "@/components/themed-text";
import RestTimerLabel from "@/components/workout/RestTimerLabel";
import { Border, Colors, Typography } from "@/constants/theme";
import { breakdownSeconds } from "@/lib/utils/conversions";
import { formatRepRange } from "@/lib/utils/repRange";
import { formatTimeInput } from "@/lib/utils/time";
import { Exercise, ExerciseMetricType, ExerciseSet } from "@/packages/shared/src";
import { FontAwesome, MaterialCommunityIcons } from "@expo/vector-icons";
import { StyleSheet, TouchableOpacity, View } from "react-native";

type Props = {
  exercise: Exercise;
  showNotes: boolean;
  supersetLabel?: string;
  /** Opens the exercise's PR screen. Left out for other people's workouts. */
  onPressName?: () => void;
};

const WorkoutHistoryExerciseBreakdown = ({ exercise, showNotes = false, supersetLabel, onPressName }: Props) => {
  const { name, metricType, notes, units, repRange } = exercise;

  const SetItem = ({ set, order, type }: { set: ExerciseSet; order: number; type: ExerciseMetricType }) => {
    const formatNumber = (value?: number, suffix = "") =>
      value === undefined || value === null ? "—" : `${value}${suffix}`;

    if (type === "reps_only") {
      return (
        <View style={styles.exerciseSetContainer}>
          <ThemedText style={styles.setText}>{supersetLabel ? "Set" : "Round"} {order}</ThemedText>
          <ThemedText style={styles.setWeightText}>{formatNumber(set.reps, " reps")}</ThemedText>
        </View>
      );
    } else if (type === "distance") {
      return (
        <View>
          {supersetLabel && <ThemedText style={styles.setText}>Set {order}</ThemedText>}
          {set.durationSec !== undefined && (
            <View style={styles.exerciseSetContainer}>
              <ThemedText style={styles.setText}>Duration</ThemedText>
              <ThemedText style={{ ...styles.setWeightText, color: Colors.accent.secondary }}>
                {breakdownSeconds(set.durationSec).minutes} mins
              </ThemedText>
            </View>
          )}
          <View style={styles.exerciseSetContainer}>
            <ThemedText style={styles.setText}>Distance</ThemedText>
            <ThemedText style={{ ...styles.setWeightText, color: Colors.accent.secondary }}>
              {formatNumber(set.distanceMiles, ` ${units ?? "mi"}`)}
            </ThemedText>
          </View>
        </View>
      );
    } else if (type === "weight_reps") {
      return (
        <View style={styles.exerciseSetContainer}>
          <ThemedText style={styles.setText}>Set {order}</ThemedText>
          <View style={{ flexDirection: "row", gap: 15 }}>
            <ThemedText style={styles.setRepText}>{formatNumber(set.reps, " reps")}</ThemedText>
            <ThemedText style={styles.setWeightText}>{formatNumber(set.weight, ` ${units ?? "lbs"}`)}</ThemedText>
          </View>
        </View>
      );
    } else if (type === "weight_distance") {
      return (
        <View style={styles.exerciseSetContainer}>
          <ThemedText style={styles.setText}>Set {order}</ThemedText>
          <View style={{ flexDirection: "row", gap: 15 }}>
            <ThemedText style={styles.setRepText}>
              {formatNumber(set.distanceMiles, ` ${exercise.distanceUnit ?? "yd"}`)}
            </ThemedText>
            <ThemedText style={styles.setWeightText}>{formatNumber(set.weight, ` ${units ?? "lbs"}`)}</ThemedText>
          </View>
        </View>
      );
    } else if (type === "duration" || type === "time") {
      return (
        <View style={styles.exerciseSetContainer}>
          <ThemedText style={styles.setText}>{supersetLabel ? `Set ${order}` : "Duration"}</ThemedText>
          <ThemedText style={styles.setWeightText}>
            {set.durationSec === undefined ? "—" : formatTimeInput(set.durationSec)}
          </ThemedText>
        </View>
      );
    } else if (type === "calories") {
      return (
        <View style={styles.exerciseSetContainer}>
          <ThemedText style={styles.setText}>{supersetLabel ? `Set ${order}` : "Calories"}</ThemedText>
          <ThemedText style={styles.setWeightText}>{formatNumber(set.calories, " cal")}</ThemedText>
        </View>
      );
    } else if (type === "completion") {
      return (
        <View style={styles.exerciseSetContainer}>
          <ThemedText style={styles.setText}>Activity</ThemedText>
          <ThemedText style={styles.setWeightText}>Completed</ThemedText>
        </View>
      );
    }
  };
  return (
    <View>
      <View style={{ flexDirection: "row", gap: 5, alignItems: "center" }}>
        <View
          style={[
            styles.exerciseNameAccentBar,
            {
              backgroundColor: metricType === "distance" ? Colors.accent.secondary : Colors.accent.primary,
            },
          ]}
        />
        {supersetLabel && <ThemedText style={{ color: Colors.accent.primary }}>{supersetLabel}</ThemedText>}
        <TouchableOpacity
          style={{ flexShrink: 1 }}
          activeOpacity={0.7}
          disabled={!onPressName}
          onPress={onPressName}
          accessibilityRole={onPressName ? "button" : undefined}
        >
          <ThemedText style={styles.exerciseName}>{name.toLocaleUpperCase()}</ThemedText>
        </TouchableOpacity>
      </View>

      <View style={styles.exercisesSetsContainer}>
        {exercise.sets.map((set, index) => (
          <SetItem key={set.id} set={set} order={index + 1} type={exercise.metricType} />
        ))}
      </View>
      {repRange && (
        <View style={[styles.targetContainer, styles.repRange]}>
          <MaterialCommunityIcons name="target" size={14} color={Colors.accent.primary} />
          <ThemedText style={styles.repRangeText}>
            Rep range: <ThemedText style={styles.repRangeValue}>{formatRepRange(repRange)} reps</ThemedText>
          </ThemedText>
        </View>
      )}
      {/* A superset's shared rest shows once, on its SupersetSummary. */}
      {!supersetLabel && exercise.restSeconds !== undefined && (
        <View style={styles.targetContainer}>
          <RestTimerLabel seconds={exercise.restSeconds} />
        </View>
      )}
      {notes && showNotes && (
        <View style={styles.notesOuterContainer}>
          <View style={styles.notesContainer}>
            <View style={styles.notesHeaderContainer}>
              <FontAwesome name="sticky-note" size={12} color={Colors.icon} />
              <ThemedText style={styles.notesTitle}>{name.toLocaleUpperCase()} NOTES</ThemedText>
            </View>
            <ThemedText style={styles.notesText}>{notes}</ThemedText>
          </View>
        </View>
      )}
    </View>
  );
};

export default WorkoutHistoryExerciseBreakdown;

const styles = StyleSheet.create({
  exerciseNameAccentBar: {
    height: 20,
    width: 4,
    borderRadius: 9999,
  },
  exerciseName: {
    fontFamily: Typography.family.primary.bold,
    letterSpacing: 0.4,
  },
  exercisesSetsContainer: {
    paddingLeft: 10,
    marginTop: 12,
    gap: 8,
  },
  targetContainer: {
    paddingLeft: 10,
    marginTop: 10,
  },
  repRange: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  repRangeText: {
    color: Colors.icon,
    fontSize: 12,
    flexShrink: 1,
  },
  repRangeValue: {
    color: Colors.accent.primary,
    fontSize: 12,
  },
  exerciseSetContainer: {
    backgroundColor: Colors.background.secondary,
    borderRadius: Border.radius.sm,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    padding: 8,
  },
  setText: {
    fontSize: 12,
    fontFamily: Typography.family.secondary.regular,
    color: Colors.icon,
  },
  setRepText: {
    fontSize: 14,
    fontFamily: Typography.family.primary.semibold,
    color: Colors.gray,
  },
  setWeightText: {
    fontSize: 14,
    fontFamily: Typography.family.secondary.semibold,
    color: Colors.accent.primary,
  },

  // Notes
  notesOuterContainer: {
    paddingLeft: 10,
    paddingTop: 10,
  },
  notesContainer: {
    gap: 5,
    borderRadius: Border.radius.md,
    backgroundColor: Colors.background.secondary,
    padding: 16,
    borderColor: Colors.cardBorder,
    borderWidth: 1,
  },
  notesHeaderContainer: {
    flexDirection: "row",
    gap: 8,
    alignItems: "center",
  },
  notesTitle: {
    fontSize: 12,
    fontFamily: Typography.family.primary.semibold,
    letterSpacing: 0.6,
    color: Colors.icon,
  },
  notesText: {
    fontSize: 12,
    color: Colors.gray,
    lineHeight: 20.8,
  },
});
