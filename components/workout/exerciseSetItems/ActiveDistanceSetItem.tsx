import { ThemedText } from "@/components/themed-text";
import RunTracker from "@/components/workout/RunTracker";
import SetCheckmark from "@/components/workout/SetCheckmark";
import Input from "@/components/ui/Input";
import { Border, Colors, Typography } from "@/constants/theme";
import { timeStringToSeconds } from "@/lib/utils/conversions";
import { sanitizeDecimalInput } from "@/lib/utils/decimalInput";
import type { LastSet } from "@/lib/utils/lastSession";
import { formatPace } from "@/lib/utils/pace";
import { isGpsRun, type ActiveRun } from "@/lib/utils/runTracker";
import { durationTimeString, formatTimeInput } from "@/lib/utils/time";
import type { Exercise, ExerciseSet } from "@/packages/shared/src";
import { Feather } from "@expo/vector-icons";
import { useEffect, useState } from "react";
import { Pressable, StyleSheet, TouchableOpacity, View } from "react-native";

/** Enough for 99:59:59. */
const MAX_TIME_DIGITS = 6;

type Props = {
  exercise: Exercise;
  set: ExerciseSet;
  /** Starts at 1. */
  setNumber: number;
  isActive: boolean;
  isCompleted: boolean;
  /** Shows the run timer instead of the distance and time fields. */
  showsRunTracker?: boolean;
  /** The run being timed for this attempt. */
  run?: ActiveRun | null;
  onEnterManually?: () => void;
  lastSet: LastSet | null;
  onUseLastSet?: () => void;
  onEditSet: (exerciseId: string, setId: string, set: ExerciseSet) => void;
  onDeleteSet?: (exerciseId: string, setId: string) => void;
};

/**
 * One attempt of a distance exercise during a workout. The current attempt is open for
 * entering distance and time; the others are one line that opens when tapped.
 */
const ActiveDistanceSetItem = ({
  exercise,
  set,
  setNumber,
  isActive,
  isCompleted,
  showsRunTracker = false,
  run = null,
  onEnterManually,
  lastSet,
  onUseLastSet,
  onEditSet,
  onDeleteSet,
}: Props) => {
  const unit = exercise.units ?? "mi";
  const pace = formatPace(set.distanceMiles, set.durationSec, unit);

  const [isOpenedByUser, setIsOpenedByUser] = useState(false);
  const isOpen = isActive || isOpenedByUser;

  // What the user typed, so in-progress text like "1." stays on screen while the saved distance is 1.
  const [distanceText, setDistanceText] = useState("");
  const distanceValue =
    Number(distanceText || 0) === (set.distanceMiles ?? 0) ? distanceText : `${set.distanceMiles ?? ""}`;

  // Set only while typing. Showing the saved time instead would turn "1:73" into "2:13" halfway through 17:30.
  const [timeText, setTimeText] = useState<string | null>(null);
  const timeValue = timeText ?? (set.durationSec ? durationTimeString(set.durationSec) : "");

  // Repeats usually cover the same distance, so start from the attempt above. Time is a result, so it isn't copied.
  useEffect(() => {
    const previousDistance = exercise.sets[setNumber - 2]?.distanceMiles;
    // GPS measures each run itself.
    if (set.distanceMiles || !previousDistance || isGpsRun(exercise)) return;
    onEditSet(exercise.id, set.id, { ...set, distanceMiles: previousDistance });
  }, [isOpen]);

  const handleEditDistance = (text: string) => {
    const value = sanitizeDecimalInput(text);
    setDistanceText(value);
    onEditSet(exercise.id, set.id, { ...set, distanceMiles: Number(value || 0) });
  };

  const handleEditTime = (text: string) => {
    // Keeps these fields open when the time is cleared to type a new one.
    onEnterManually?.();
    const digits = text.replace(/\D/g, "").replace(/^0+/, "").slice(0, MAX_TIME_DIGITS);
    const value = digits ? formatTimeInput(digits) : "";
    setTimeText(value);

    // Leave the time out when it is empty, because the Firebase client sends undefined as null.
    const { durationSec: _durationSec, ...setWithoutTime } = set;
    onEditSet(exercise.id, set.id, value ? { ...set, durationSec: timeStringToSeconds(value) } : setWithoutTime);
  };

  const deleteButton = onDeleteSet && (
    <Pressable
      onPress={() => onDeleteSet(exercise.id, set.id)}
      hitSlop={15}
      accessibilityRole="button"
      accessibilityLabel={`Delete attempt ${setNumber}`}
    >
      <Feather name="x" size={16} color={Colors.icon} />
    </Pressable>
  );

  if (!isOpen) {
    const distance = set.distanceMiles ? `${set.distanceMiles} ${unit}` : "No distance yet";
    const result = set.durationSec ? `${distance} in ${durationTimeString(set.durationSec)}` : distance;

    return (
      <View style={styles.row}>
        <TouchableOpacity
          style={styles.summary}
          activeOpacity={0.7}
          onPress={() => setIsOpenedByUser(true)}
          accessibilityRole="button"
          accessibilityLabel={`Attempt ${setNumber}${isCompleted ? ", completed" : ""}: ${[result, pace].filter(Boolean).join(", ")}`}
          accessibilityHint="Opens this attempt for editing"
        >
          <View style={styles.status}>
            {isCompleted ? (
              <SetCheckmark />
            ) : (
              <ThemedText style={styles.secondaryNumber}>{setNumber}</ThemedText>
            )}
          </View>
          <ThemedText style={styles.result}>{result}</ThemedText>
          {pace && <ThemedText style={styles.secondaryNumber}>{pace}</ThemedText>}
        </TouchableOpacity>
        {deleteButton}
      </View>
    );
  }

  const renderFields = () => (
    <>
      {lastSet && (
        <TouchableOpacity
          activeOpacity={0.7}
          disabled={!onUseLastSet || isCompleted}
          onPress={onUseLastSet}
          hitSlop={8}
          accessibilityRole={onUseLastSet && !isCompleted ? "button" : "text"}
          accessibilityLabel={`Last time, ${lastSet.date}: ${lastSet.summary}`}
          accessibilityHint={onUseLastSet && !isCompleted ? "Fills in the same distance" : undefined}
        >
          <ThemedText style={styles.label}>
            Last time:{" "}
            <ThemedText
              style={[
                styles.secondaryNumber,
                onUseLastSet && !isCompleted && { color: Colors.accent.primary },
              ]}
            >
              {lastSet.summary}
            </ThemedText>
          </ThemedText>
        </TouchableOpacity>
      )}

      <View style={styles.fields}>
        <View style={styles.field}>
          <ThemedText style={styles.label}>Distance ({unit})</ThemedText>
          <Input
            placeholder="0"
            placeholderTextColor={Colors.icon}
            value={distanceValue}
            onChangeText={handleEditDistance}
            keyboardType="decimal-pad"
            accessibilityLabel={`Attempt ${setNumber} distance in ${unit}`}
            containerStyle={styles.input}
            style={styles.inputText}
            selectTextOnFocus
          />
        </View>
        <View style={styles.field}>
          <ThemedText style={styles.label}>Time</ThemedText>
          <Input
            placeholder="0:00"
            placeholderTextColor={Colors.icon}
            value={timeValue}
            onChangeText={handleEditTime}
            onBlur={() => setTimeText(null)}
            keyboardType="number-pad"
            accessibilityLabel={`Attempt ${setNumber} time`}
            containerStyle={styles.input}
            style={styles.inputText}
            selectTextOnFocus
          />
        </View>
      </View>

      {isActive && Boolean(set.durationSec) && !set.distanceMiles && (
        <ThemedText style={styles.label}>Add your distance to see your pace.</ThemedText>
      )}

      {pace && (
        <View style={styles.paceRow}>
          <ThemedText style={styles.label}>Pace</ThemedText>
          <ThemedText style={styles.pace}>{pace}</ThemedText>
        </View>
      )}
    </>
  );

  return (
    <View style={styles.open}>
      {(exercise.sets.length > 1 || !isActive) && (
        <View style={styles.row}>
          <ThemedText style={styles.title}>Attempt {setNumber}</ThemedText>
          {!isActive && (
            <Pressable
              onPress={() => setIsOpenedByUser(false)}
              hitSlop={12}
              accessibilityRole="button"
              accessibilityLabel={`Close attempt ${setNumber}`}
            >
              <Feather name="chevron-up" size={18} color={Colors.icon} />
            </Pressable>
          )}
          {!run && deleteButton}
        </View>
      )}

      {showsRunTracker ? (
        <RunTracker
          exercise={exercise}
          set={set}
          run={run}
          lastSet={lastSet}
          onEnterManually={() => onEnterManually?.()}
        />
      ) : (
        renderFields()
      )}
    </View>
  );
};

export default ActiveDistanceSetItem;

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  summary: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minHeight: 32,
  },
  status: {
    width: 20,
    alignItems: "center",
  },
  result: {
    flex: 1,
    fontFamily: Typography.family.secondary.regular,
    fontSize: 14,
  },
  secondaryNumber: {
    color: Colors.text.secondary,
    fontFamily: Typography.family.secondary.regular,
    fontSize: 12,
  },
  open: {
    gap: 12,
  },
  title: {
    flex: 1,
    fontFamily: Typography.family.primary.semibold,
    fontSize: 14,
  },
  label: {
    color: Colors.text.secondary,
    fontSize: 12,
  },
  fields: {
    flexDirection: "row",
    gap: 12,
  },
  field: {
    flex: 1,
    gap: 6,
  },
  input: {
    height: 56,
    paddingHorizontal: 8,
    backgroundColor: Colors.background.primary,
    borderColor: Colors.inputBorder,
    borderRadius: Border.radius.md,
  },
  inputText: {
    fontFamily: Typography.family.secondary.semibold,
    fontSize: 20,
    textAlign: "center",
  },
  paceRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  pace: {
    color: Colors.accent.primary,
    fontFamily: Typography.family.secondary.semibold,
    fontSize: 16,
  },
});
