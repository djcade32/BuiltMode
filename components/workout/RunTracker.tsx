import { ThemedText } from "@/components/themed-text";
import RunLocationModal from "@/components/workout/RunLocationModal";
import ThemedButton from "@/components/ui/ThemedButton";
import { Border, Colors, Typography } from "@/constants/theme";
import type { LastSet } from "@/lib/utils/lastSession";
import { getRunElapsedSeconds, getRunLabels, isGpsRun, type ActiveRun } from "@/lib/utils/runTracker";
import { durationTimeString } from "@/lib/utils/time";
import type { Exercise, ExerciseSet } from "@/packages/shared/src";
import { hasAskedForLocation, startRun } from "@/services/run-location-service";
import { useWorkoutStore } from "@/stores/workout-store";
import { useEffect, useState } from "react";
import { StyleSheet, TouchableOpacity, View } from "react-native";

const GPS_ON_COLOR = "#4CAF7A";

type Props = {
  exercise: Exercise;
  set: ExerciseSet;
  /** Null until the run starts. */
  run: ActiveRun | null;
  lastSet: LastSet | null;
  onEnterManually: () => void;
};

/** Times a run and, outdoors, measures its distance. */
const RunTracker = ({ exercise, set, run, lastSet, onEnterManually }: Props) =>
  run ? (
    <RunInProgress exercise={exercise} run={run} />
  ) : (
    <RunReady exercise={exercise} set={set} lastSet={lastSet} onEnterManually={onEnterManually} />
  );

const RunReady = ({ exercise, set, lastSet, onEnterManually }: Omit<Props, "run">) => {
  // The first start waits for the user to answer the location question.
  const [isStarting, setIsStarting] = useState(false);
  const [isExplainingLocation, setIsExplainingLocation] = useState(false);

  const start = async () => {
    setIsExplainingLocation(false);
    await startRun(exercise, set.id);
    setIsStarting(false);
  };

  const handleStart = async () => {
    setIsStarting(true);
    if (isGpsRun(exercise) && !(await hasAskedForLocation())) setIsExplainingLocation(true);
    else await start();
  };

  const handleCancel = () => {
    setIsExplainingLocation(false);
    setIsStarting(false);
  };

  return (
    <View style={styles.container}>
      {lastSet && (
        <ThemedText style={styles.label} accessibilityLabel={`Last time, ${lastSet.date}: ${lastSet.summary}`}>
          Last time: <ThemedText style={styles.smallValue}>{lastSet.summary}</ThemedText>
        </ThemedText>
      )}
      <View style={styles.center}>
        <ThemedText style={[styles.time, { color: Colors.icon }]}>00:00</ThemedText>
        {Boolean(set.distanceMiles) && (
          <ThemedText style={styles.label}>
            Planned: {set.distanceMiles} {exercise.units ?? "mi"}
          </ThemedText>
        )}
        <ThemedText style={[styles.label, styles.hint]}>
          {isGpsRun(exercise)
            ? "Tracks your time and distance, even with your phone locked."
            : "Tracks your time, even with your phone locked."}
        </ThemedText>
      </View>
      <ThemedButton title="START RUN" onPress={handleStart} disabled={isStarting} />
      <TouchableOpacity
        style={styles.textButton}
        onPress={onEnterManually}
        disabled={isStarting}
        accessibilityRole="button"
      >
        <ThemedText style={styles.textButtonLabel}>Enter it myself</ThemedText>
      </TouchableOpacity>
      {isExplainingLocation && <RunLocationModal onContinue={start} onCancel={handleCancel} />}
    </View>
  );
};

const RunInProgress = ({ exercise, run }: { exercise: Exercise; run: ActiveRun }) => {
  const { pauseRun, resumeRun, finishRun } = useWorkoutStore.getState();
  const isPaused = run.startedAtMs === null;

  // The time always comes from when the run started, so a late tick never loses any of it.
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    if (run.startedAtMs === null) return;
    const interval = setInterval(() => setNowMs(Date.now()), 500);
    return () => clearInterval(interval);
  }, [run.startedAtMs]);

  const { distance, pace } = getRunLabels(run, exercise.units, nowMs);
  const unit = exercise.units ?? "mi";

  return (
    <View style={styles.container}>
      <View style={styles.center}>
        <RunStatus exercise={exercise} run={run} />
        <ThemedText
          style={styles.time}
          numberOfLines={1}
          adjustsFontSizeToFit
          accessibilityRole="timer"
          testID="run-time"
        >
          {durationTimeString(getRunElapsedSeconds(run, nowMs))}
        </ThemedText>
        <ThemedText style={styles.label}>Time</ThemedText>
        {distance && (
          <View style={styles.stats}>
            <View style={styles.stat} accessible accessibilityLabel={`Distance: ${distance}`}>
              <ThemedText style={styles.statValue}>{distance.split(" ")[0]}</ThemedText>
              <ThemedText style={styles.label}>Distance ({unit})</ThemedText>
            </View>
            {(unit === "mi" || unit === "km") && (
              <View style={styles.stat} accessible accessibilityLabel={`Pace: ${pace ?? "not ready yet"}`}>
                <ThemedText style={[styles.statValue, { color: Colors.accent.primary }]}>
                  {pace?.split(" ")[0] ?? "-:--"}
                </ThemedText>
                <ThemedText style={styles.label}>Pace (/{unit})</ThemedText>
              </View>
            )}
          </View>
        )}
      </View>
      <View style={styles.actions}>
        <ThemedButton
          title={isPaused ? "FINISH" : "PAUSE"}
          onPress={isPaused ? finishRun : pauseRun}
          style={[styles.action, styles.secondaryAction]}
          textStyle={{ color: Colors.text.primary }}
        />
        <ThemedButton
          title={isPaused ? "RESUME" : "FINISH"}
          onPress={isPaused ? resumeRun : finishRun}
          style={styles.action}
        />
      </View>
    </View>
  );
};

const RunStatus = ({ exercise, run }: { exercise: Exercise; run: ActiveRun }) => {
  if (run.startedAtMs === null) return <ThemedText style={styles.paused}>PAUSED</ThemedText>;
  if (!isGpsRun(exercise)) return null;
  if (!run.usesGps) {
    return (
      <ThemedText style={[styles.label, styles.hint]}>
        Timing only. To measure distance, allow precise location for BuiltMode in Settings.
      </ThemedText>
    );
  }
  return (
    <View style={styles.gps}>
      <View style={[styles.gpsDot, { backgroundColor: run.lastPoint ? GPS_ON_COLOR : Colors.icon }]} />
      <ThemedText style={styles.label}>{run.lastPoint ? "GPS on" : "Finding GPS…"}</ThemedText>
    </View>
  );
};

export default RunTracker;

const styles = StyleSheet.create({
  container: {
    gap: 16,
  },
  center: {
    alignItems: "center",
    gap: 8,
    paddingVertical: 24,
  },
  label: {
    color: Colors.text.secondary,
    fontSize: 12,
  },
  smallValue: {
    color: Colors.accent.primary,
    fontFamily: Typography.family.secondary.semibold,
    fontSize: 12,
  },
  hint: {
    maxWidth: 220,
    textAlign: "center",
  },
  time: {
    fontFamily: Typography.family.secondary.bold,
    fontSize: 56,
    lineHeight: 68,
  },
  stats: {
    flexDirection: "row",
    alignSelf: "stretch",
    paddingTop: 16,
  },
  stat: {
    flex: 1,
    alignItems: "center",
    gap: 4,
  },
  statValue: {
    fontFamily: Typography.family.secondary.semibold,
    fontSize: 24,
    lineHeight: 32,
  },
  actions: {
    flexDirection: "row",
    gap: 12,
  },
  action: {
    flex: 1,
    paddingHorizontal: 8,
  },
  secondaryAction: {
    backgroundColor: "transparent",
    borderWidth: 1,
    borderColor: Colors.icon,
    borderRadius: Border.radius.md,
    shadowOpacity: 0,
    elevation: 0,
  },
  textButton: {
    alignItems: "center",
    paddingVertical: 8,
  },
  textButtonLabel: {
    color: Colors.accent.primary,
    fontSize: 14,
  },
  paused: {
    color: Colors.text.secondary,
    fontFamily: Typography.family.primary.semibold,
    fontSize: 12,
    letterSpacing: 1.8,
  },
  gps: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  gpsDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
});
