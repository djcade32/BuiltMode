import { ThemedText } from "@/components/themed-text";
import { Colors, Typography } from "@/constants/theme";
import type { Exercise, ExerciseMetricType } from "@/packages/shared/src";
import { StyleSheet, View } from "react-native";

export type SetLabel = "Set" | "Round" | "Attempt";

export const SET_LABEL_WIDTHS: Record<SetLabel, number> = { Set: 28, Round: 36, Attempt: 48 };

/** What one set of this kind of exercise is called. */
export function getSetLabel(metricType: ExerciseMetricType): SetLabel {
  switch (metricType) {
    case "duration":
    case "reps_only":
      return "Round";
    case "distance":
      return "Attempt";
    default:
      return "Set";
  }
}

/** Widths the header shares with the set rows, so the columns line up. PREVIOUS takes the space left over. */
export const SET_COLUMNS = {
  gap: 8,
  weight: 78,
  reps: 62,
  distance: 78,
  /** For exercises that only log one number. */
  single: 100,
  timerButton: 32,
  remove: 16,
};

type Column = { label: string; width: number };

function getInputColumns({ metricType, units, distanceUnit }: Exercise, hasTimerButton: boolean): Column[] {
  switch (metricType) {
    case "weight_reps":
      return [
        { label: units ?? "lbs", width: SET_COLUMNS.weight },
        { label: "reps", width: SET_COLUMNS.reps },
      ];
    case "weight_distance":
      return [
        { label: units ?? "lbs", width: SET_COLUMNS.weight },
        { label: distanceUnit ?? "yd", width: SET_COLUMNS.distance },
      ];
    case "reps_only":
      return [{ label: "reps", width: SET_COLUMNS.single }];
    case "distance":
      return [{ label: units ?? "mi", width: SET_COLUMNS.single }];
    case "duration":
      return [
        { label: "time", width: SET_COLUMNS.single },
        ...(hasTimerButton ? [{ label: "", width: SET_COLUMNS.timerButton }] : []),
      ];
    default:
      return [];
  }
}

type Props = {
  exercise: Exercise;
  /** Leaves room for the play button beside timed sets. */
  hasTimerButton?: boolean;
};

/** The headings above an exercise's sets: SET, PREVIOUS, LBS, REPS. */
const SetTableHeader = ({ exercise, hasTimerButton = false }: Props) => {
  const setLabel = getSetLabel(exercise.metricType);

  return (
    <View style={styles.container}>
      <HeaderText label={setLabel} style={{ width: SET_LABEL_WIDTHS[setLabel] }} />
      <HeaderText label="previous" style={{ flex: 1 }} />
      {getInputColumns(exercise, hasTimerButton).map(({ label, width }) => (
        <HeaderText key={label} label={label} style={{ width }} />
      ))}
      <View style={{ width: SET_COLUMNS.remove }} />
    </View>
  );
};

const HeaderText = ({ label, style }: { label: string; style: { width: number } | { flex: number } }) => (
  <ThemedText style={[styles.label, style]} numberOfLines={1} adjustsFontSizeToFit>
    {label.toUpperCase()}
  </ThemedText>
);

export default SetTableHeader;

const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    alignItems: "center",
    gap: SET_COLUMNS.gap,
    // Matches the padding and border around each set row.
    paddingHorizontal: 12,
  },
  label: {
    color: Colors.text.secondary,
    fontFamily: Typography.family.secondary.regular,
    fontSize: 10,
    lineHeight: 16,
    textAlign: "center",
  },
});
