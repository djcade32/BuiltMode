import { ExerciseUnit } from "@/packages/shared/src";
import { Button, HStack, Image, ProgressView, Spacer, Text, VStack } from "@expo/ui/swift-ui";
import {
  accessibilityLabel,
  background,
  border,
  buttonStyle,
  clipped,
  controlSize,
  cornerRadius,
  font,
  foregroundStyle,
  frame,
  labelsHidden,
  lineLimit,
  minimumScaleFactor,
  multilineTextAlignment,
  padding,
  resizable,
  tint,
  widgetAccentedRenderingMode,
} from "@expo/ui/swift-ui/modifiers";
import { createLiveActivity } from "expo-widgets";

export type WorkoutLiveActivityProps = {
  /**
   * Identifies the active workout.
   */
  workoutId: string;

  /**
   * Display name of the workout.
   */
  workoutName: string;

  /**
   * Original Unix timestamp representing when the workout began.
   */
  startedAtMs: number;

  /**
   * Effective start point for the running timer.
   *
   * This may differ from startedAtMs after pausing and resuming.
   */
  timerStartedAtMs: number;

  /**
   * Elapsed workout time at the moment this state was created.
   *
   * Used to freeze the timer while the workout is paused.
   */
  elapsedSeconds: number;

  /**
   * Current exercise being performed.
   */
  exerciseName: string | null;

  /**
   * Position of the active exercise within the workout.
   */
  exerciseNumber: number;
  totalExercises: number;

  /**
   * True after every exercise in the workout has been completed.
   */
  isWorkoutComplete: boolean;

  /**
   * Identifies the active exercise and set used by the interaction target.
   */
  currentExerciseId: string | null;
  currentSetId: string | null;

  /**
   * Whether the current set may be completed from the Live Activity.
   */
  canCompleteCurrentSet: boolean;

  /**
   * True before a run starts. Runs start in the app, so the views say where.
   */
  needsRunStart: boolean;

  /**
   * True for an activity with no sets or values, such as a class.
   */
  isCompletionOnly: boolean;

  /**
   * Current set position within the active exercise.
   *
   * This should be one-based for display purposes.
   */
  setNumber: number;

  /**
   * Total number of sets in the active exercise.
   */
  totalSets: number;

  /**
   * Optional metrics for the current set.
   */
  weight?: number;
  reps?: number;
  durationSeconds?: number;
  distance?: number;
  distanceUnit?: "mi" | "km" | "m" | "yd";
  units: ExerciseUnit | null;

  /**
   * Unix timestamp representing when the rest timer ends.
   */
  restEndsAtMs?: number;

  /**
   * Current workout state.
   */
  isResting: boolean;
  isPaused: boolean;

  /**
   * The workout's rest or manual timer, or null when none is running.
   * While one runs, the Live Activity shows the rest view instead of the
   * exercise view. timerEndsAtMs is null while the timer is paused, and
   * timerPausedSeconds then holds the frozen remaining time.
   */
  timerId: string | null;
  timerKind: "rest" | "manual" | null;
  timerEndsAtMs: number | null;
  timerPausedSeconds: number;
  /**
   * Full timer length including adjustments. Null hides the progress bar.
   */
  timerTotalSeconds: number | null;

  /**
   * The countdown started on the current timed set. Only one is set at a time:
   * the end time while it runs, or the seconds left while it is paused.
   */
  setTimerEndsAtMs: number | null;
  setTimerPausedSeconds: number | null;

  /**
   * The run being timed on the current set. Only one of the first two is set at
   * a time: when the run clock started, or the seconds on it while paused.
   * Distance and pace, such as "2.01 mi" and "8:48 /mi", are null without GPS.
   */
  runStartedAtMs: number | null;
  runPausedSeconds: number | null;
  runDistance: string | null;
  runPace: string | null;

  /**
   * Shared App Group URI for the BuiltMode logo.
   */
  logoUri: string;
};

/**
 * SDK 56 widget view.
 *
 * This function must remain a pure display component. Do not use Zustand,
 * React hooks, Firestore, Expo Router, or other application services here.
 */
function WorkoutLiveActivityView(props: WorkoutLiveActivityProps) {
  "widget";

  /*
   * Keep values used by the widget inside this function.
   * The widget executes in a separate extension runtime.
   */
  const backgroundColor = "#0F1113";
  const goldColor = "#C6A34A";
  const whiteColor = "#FFFFFF";
  const mutedColor = "#6B7280";
  const borderColor = "#1F2228";

  const formatNumber = (value: number): string => {
    const roundedValue = Math.round(value);

    return value === roundedValue ? `${roundedValue}` : value.toFixed(1);
  };

  const formatDuration = (totalSeconds: number): string => {
    const safeSeconds = Math.max(0, Math.floor(totalSeconds));
    const minutes = Math.floor(safeSeconds / 60);
    const seconds = safeSeconds % 60;

    const formattedSeconds = seconds < 10 ? `0${seconds}` : `${seconds}`;

    return `${minutes}:${formattedSeconds}`;
  };

  let metricLabel = "READY";

  if (props.isWorkoutComplete) {
    metricLabel = "WORKOUT COMPLETE";
  } else if (props.isCompletionOnly) {
    metricLabel = "IN PROGRESS";
  } else if (props.weight != null && props.reps != null) {
    const unit = props.units ? props.units.toLocaleUpperCase() : "LB";
    metricLabel = `${formatNumber(props.weight)} ${unit} × ${formatNumber(props.reps)}`;
  } else if (props.weight != null && props.distance != null) {
    // Weight + distance, such as a sled push: `units` holds the weight unit.
    const weightUnit = props.units ? props.units.toLocaleUpperCase() : "LB";
    const distanceUnit = props.distanceUnit ? props.distanceUnit.toLocaleUpperCase() : "YD";
    metricLabel = `${formatNumber(props.weight)} ${weightUnit} × ${formatNumber(props.distance)} ${distanceUnit}`;
  } else if (props.reps != null) {
    metricLabel = `${formatNumber(props.reps)} REPS`;
  } else if (props.durationSeconds != null) {
    metricLabel = formatDuration(props.durationSeconds);
  } else if (props.distance != null) {
    const unit = props.units ? props.units.toLocaleUpperCase() : "MI";
    metricLabel = `${formatNumber(props.distance)} ${unit}`;
  }

  const exerciseLabel = props.isWorkoutComplete
    ? props.workoutName?.trim() || "Workout"
    : props.exerciseName?.trim() || props.workoutName?.trim() || "Active Workout";

  const displayedExerciseNumber =
    props.totalExercises > 0 ? Math.min(Math.max(props.exerciseNumber, 1), props.totalExercises) : 0;

  const displayedSetNumber = props.setNumber > 0 ? props.setNumber : 1;

  const exerciseTrackerLabel = props.isWorkoutComplete
    ? `${props.totalExercises} OF ${props.totalExercises} EXERCISES`
    : props.totalExercises > 0
      ? `EXERCISE ${displayedExerciseNumber} OF ${props.totalExercises}`
      : "NO EXERCISES";

  const setTrackerLabel = props.isWorkoutComplete
    ? "ALL SETS COMPLETE"
    : props.isCompletionOnly
      ? ""
    : props.totalSets > 0
      ? `SET ${displayedSetNumber} OF ${props.totalSets}`
      : "NO ACTIVE SET";

  /*
   * A set timer counts down in place of the set's planned time. `!= null` also
   * covers an activity started by an app version that did not send these values.
   */
  const isSetTimerPaused = props.setTimerPausedSeconds != null;
  const hasSetTimer = !props.isWorkoutComplete && (isSetTimerPaused || props.setTimerEndsAtMs != null);

  let metricHeaderLabel = "CURRENT SET";

  if (props.isWorkoutComplete || props.isCompletionOnly) {
    metricHeaderLabel = "STATUS";
  } else if (hasSetTimer) {
    metricHeaderLabel = isSetTimerPaused ? "PAUSED" : "TIME LEFT";
  } else if (props.needsRunStart) {
    metricHeaderLabel = props.distance != null ? `PLANNED · ${metricLabel}` : "READY";
  }

  const phoneMetricLabel = props.needsRunStart ? "Open BuiltMode to start your run" : metricLabel;

  const completesExercise = props.totalSets > 0 && displayedSetNumber >= props.totalSets;

  const completionButtonLabel = props.isCompletionOnly
    ? "FINISH ACTIVITY"
    : completesExercise ? "FINISH EXERCISE" : "COMPLETE SET";

  const completionTarget =
    !props.isWorkoutComplete && props.canCompleteCurrentSet && props.currentExerciseId && props.currentSetId
      ? [
          "builtmode.complete-current-set",
          encodeURIComponent(props.workoutId),
          encodeURIComponent(props.currentExerciseId),
          encodeURIComponent(props.currentSetId),
        ].join("|")
      : null;

  /*
   * SwiftUI requires a closed date range for the native timer.
   * Seven days is safely beyond a normal workout duration.
   */
  const timerLowerDate = new Date(props.timerStartedAtMs);
  const timerUpperDate = new Date(props.timerStartedAtMs + 7 * 24 * 60 * 60 * 1000);

  /*
   * Freeze the displayed timer at the current elapsed duration
   * whenever the workout is paused.
   */
  const timerPauseDate = props.isPaused
    ? new Date(props.timerStartedAtMs + Math.max(0, props.elapsedSeconds) * 1000)
    : undefined;

  /**
   * Logo and workout duration, shared by the exercise and rest views.
   */
  const header = (
    <HStack alignment="center">
      <Image
        uiImage={props.logoUri}
        modifiers={[
          resizable(),
          widgetAccentedRenderingMode("fullColor"),
          frame({
            width: 105,
            height: 18,
          }),
        ]}
      />

      <Spacer />

      <VStack
        alignment="trailing"
        spacing={2}
        modifiers={[
          frame({
            width: 92,
            alignment: "trailing",
          }),
        ]}
      >
        <Text
          modifiers={[
            font({
              size: 9,
              family: "JetBrainsMono-Medium",
            }),
            foregroundStyle(mutedColor),
            multilineTextAlignment("trailing"),
            frame({
              width: 92,
              alignment: "trailing",
            }),
          ]}
        >
          DURATION
        </Text>

        <Text
          timerInterval={{
            lower: timerLowerDate,
            upper: timerUpperDate,
          }}
          countsDown={false}
          pauseTime={timerPauseDate}
          modifiers={[
            font({
              design: "monospaced",
              size: 16,
              weight: "bold",
            }),
            foregroundStyle(props.isPaused ? mutedColor : goldColor),
            multilineTextAlignment("trailing"),
            frame({
              width: 92,
              alignment: "trailing",
            }),
          ]}
        />
      </VStack>
    </HStack>
  );

  /*
   * Rest view: replaces the exercise view while a rest or manual timer runs.
   */
  const hasTimer = props.timerId !== null && props.timerKind !== null;
  const isTimerPaused = hasTimer && props.timerEndsAtMs === null;
  const timerEndsAtMs = props.timerEndsAtMs ?? 0;
  const timerStatusLabel = isTimerPaused ? "PAUSED" : props.timerKind === "rest" ? "REST" : "TIMER";
  const timerColor = isTimerPaused ? mutedColor : goldColor;

  /*
   * Run view: replaces the other views while a run is being timed. iOS counts
   * the time up itself, so it keeps moving without app updates.
   */
  const isRunPaused = props.runPausedSeconds != null;
  const hasRun = !props.isWorkoutComplete && (isRunPaused || props.runStartedAtMs != null);
  const statusIcon = hasRun ? "figure.run" : hasTimer || hasSetTimer ? "timer" : "figure.strengthtraining.traditional";

  const nextSetLabel =
    props.isWorkoutComplete || !props.canCompleteCurrentSet
      ? exerciseTrackerLabel
      : props.isCompletionOnly
        ? exerciseTrackerLabel
        : `NEXT · SET ${displayedSetNumber} OF ${props.totalSets} · ${metricLabel}`;

  // Handled by workout-live-activity-service. Format: action|workoutId|timerId[|seconds].
  const adjustTimerAction = "builtmode.adjust-timer";
  const skipTimerAction = "builtmode.skip-timer";
  const timerTarget = (action: string, ...values: string[]) =>
    [action, props.workoutId, props.timerId ?? "", ...values].map(encodeURIComponent).join("|");

  /*
   * iOS draws the countdown and the bar itself, so both keep moving without
   * app updates. The countdown stops at 0:00 if the app cannot clear it.
   * The rest or manual timer comes first, then the current set's timer.
   */
  const isCountdownPaused = hasTimer ? isTimerPaused : isSetTimerPaused;
  const countdownPausedSeconds = hasTimer ? props.timerPausedSeconds : (props.setTimerPausedSeconds ?? 0);
  const countdownEndsAtMs = hasTimer ? timerEndsAtMs : (props.setTimerEndsAtMs ?? 0);

  const renderCountdown = (size: number, width: number, alignment: "center" | "leading" = "center") => {
    const modifiers = [
      font({ design: "monospaced", size, weight: "bold" }),
      foregroundStyle(isCountdownPaused ? mutedColor : goldColor),
      multilineTextAlignment(alignment),
      frame({ width, alignment }),
    ];

    return isCountdownPaused ? (
      <Text modifiers={modifiers}>{formatDuration(countdownPausedSeconds)}</Text>
    ) : (
      <Text
        timerInterval={{ lower: new Date(countdownEndsAtMs - 24 * 60 * 60 * 1000), upper: new Date(countdownEndsAtMs) }}
        countsDown
        modifiers={modifiers}
      />
    );
  };

  // A set of an hour or more needs room for "1:05:00".
  const compactCountdownWidth = !hasTimer && (props.durationSeconds ?? 0) >= 3600 ? 58 : 44;

  /*
   * A timer-driven ProgressView also draws its own time label under the bar.
   * Clipping to the top 4pt keeps only the bar.
   */
  const progressModifiers = [tint(timerColor), labelsHidden(), frame({ height: 4, alignment: "top" }), clipped()];
  const totalSeconds = props.timerTotalSeconds ?? 0;
  const progressBar =
    totalSeconds <= 0 ? null : isTimerPaused ? (
      <ProgressView
        value={Math.min(1, Math.max(0, 1 - props.timerPausedSeconds / totalSeconds))}
        modifiers={progressModifiers}
      />
    ) : (
      <ProgressView
        timerInterval={{ lower: new Date(timerEndsAtMs - totalSeconds * 1000), upper: new Date(timerEndsAtMs) }}
        countsDown={false}
        modifiers={progressModifiers}
      />
    );

  const renderRunTime = (size: number, width: number, alignment: "center" | "leading" = "leading") => {
    const modifiers = [
      font({ design: "monospaced", size, weight: "bold" }),
      foregroundStyle(isRunPaused ? mutedColor : whiteColor),
      multilineTextAlignment(alignment),
      lineLimit(1),
      minimumScaleFactor(0.7),
      frame({ width, alignment }),
    ];
    const pausedSeconds = props.runPausedSeconds ?? 0;
    const hours = Math.floor(pausedSeconds / 3600);
    const minutes = Math.floor((pausedSeconds % 3600) / 60);
    // Matches the native clock, which shows "1:05:00" from an hour on.
    const pausedLabel =
      hours > 0
        ? `${hours}:${minutes < 10 ? "0" : ""}${formatDuration(pausedSeconds % 3600)}`
        : formatDuration(pausedSeconds);
    const startedAtMs = props.runStartedAtMs ?? 0;

    return isRunPaused ? (
      <Text modifiers={modifiers}>{pausedLabel}</Text>
    ) : (
      <Text
        timerInterval={{ lower: new Date(startedAtMs), upper: new Date(startedAtMs + 24 * 60 * 60 * 1000) }}
        countsDown={false}
        modifiers={modifiers}
      />
    );
  };

  const runLabelModifiers = [font({ size: 9, family: "JetBrainsMono-Medium" }), foregroundStyle(mutedColor)];
  const renderRunStat = (label: string, value: string, color: string, size: number) => (
    <VStack alignment="leading" spacing={2}>
      <Text modifiers={runLabelModifiers}>{label}</Text>
      <Text
        modifiers={[
          font({ design: "monospaced", size, weight: "bold" }),
          foregroundStyle(color),
          lineLimit(1),
          minimumScaleFactor(0.7),
        ]}
      >
        {value}
      </Text>
    </VStack>
  );

  // Handled by workout-live-activity-service. Format: action|workoutId|setId.
  const runTarget = [
    isRunPaused ? "builtmode.resume-run" : "builtmode.pause-run",
    encodeURIComponent(props.workoutId),
    encodeURIComponent(props.currentSetId ?? ""),
  ].join("|");
  const runButtonLabel = isRunPaused ? "RESUME" : "PAUSE";

  const renderRun = (titleSize: number, timeSize: number, statSize: number) => (
    <VStack alignment="leading" spacing={8}>
      <HStack alignment="center">
        <Text modifiers={[font({ size: titleSize, weight: "bold" }), foregroundStyle(whiteColor), lineLimit(1)]}>
          {exerciseLabel}
        </Text>
        <Spacer />
        <Button
          target={runTarget}
          label={runButtonLabel}
          systemImage={isRunPaused ? "play.fill" : "pause.fill"}
          modifiers={[
            buttonStyle(isRunPaused ? "borderedProminent" : "bordered"),
            controlSize("mini"),
            tint(isRunPaused ? goldColor : whiteColor),
          ]}
        />
      </HStack>
      <HStack alignment="bottom">
        <VStack alignment="leading" spacing={2}>
          <Text modifiers={runLabelModifiers}>{isRunPaused ? "PAUSED" : "TIME"}</Text>
          {renderRunTime(timeSize, 112)}
        </VStack>
        <Spacer />
        {props.runDistance != null ? renderRunStat("DISTANCE", props.runDistance, whiteColor, statSize) : null}
        {props.runDistance != null ? <Spacer /> : null}
        {props.runPace != null ? renderRunStat("PACE", props.runPace, goldColor, statSize) : null}
      </HStack>
    </VStack>
  );

  const runBanner = (
    <VStack
      alignment="leading"
      spacing={8}
      modifiers={[
        padding({ horizontal: 16, vertical: 12 }),
        background(backgroundColor),
        border({ color: borderColor, width: 1 }),
        cornerRadius(18),
      ]}
    >
      {header}
      {renderRun(18, 24, 16)}
    </VStack>
  );

  const smallButtonModifiers = [buttonStyle("bordered"), controlSize("mini"), tint(whiteColor)];

  const renderTimerControls = (countdownSize: number) => (
    <HStack alignment="center" spacing={6}>
      <Button target={timerTarget(adjustTimerAction, "-15")} label="-15s" modifiers={smallButtonModifiers} />
      <Spacer />
      {renderCountdown(countdownSize, 96)}
      <Spacer />
      <Button target={timerTarget(adjustTimerAction, "15")} label="+15s" modifiers={smallButtonModifiers} />
      <Button
        target={timerTarget(skipTimerAction)}
        label="SKIP"
        modifiers={[buttonStyle("borderedProminent"), controlSize("mini"), tint(goldColor)]}
      />
    </HStack>
  );

  const renderTimerSummary = (titleSize: number) => (
    <VStack alignment="leading" spacing={3}>
      <HStack alignment="center">
        <Text modifiers={[font({ size: titleSize, weight: "bold" }), foregroundStyle(whiteColor)]}>{exerciseLabel}</Text>
        <Spacer />
        <Text modifiers={[font({ size: 11, family: "JetBrainsMono-Medium" }), foregroundStyle(timerColor)]}>
          {timerStatusLabel}
        </Text>
      </HStack>
      <Text modifiers={[font({ size: 11, family: "JetBrainsMono-Medium" }), foregroundStyle(mutedColor)]}>
        {nextSetLabel}
      </Text>
    </VStack>
  );

  const restBanner = (
    <VStack
      alignment="leading"
      spacing={8}
      modifiers={[
        padding({ horizontal: 16, vertical: 12 }),
        background(backgroundColor),
        border({ color: borderColor, width: 1 }),
        cornerRadius(18),
      ]}
    >
      {header}
      {renderTimerSummary(18)}
      {progressBar}
      {renderTimerControls(26)}
    </VStack>
  );

  /*
   * Apple Watch view. There is only room for three short lines and one button,
   * so each line shrinks to fit and the button is an icon.
   */
  const watchLineModifiers = [lineLimit(1), minimumScaleFactor(0.7)];
  const watchDetailFont = font({ size: 11, family: "JetBrainsMono-Medium" });

  const watchExerciseLines = (
    <VStack alignment="leading" spacing={2}>
      <Text modifiers={[font({ size: 15, weight: "bold" }), foregroundStyle(whiteColor), ...watchLineModifiers]}>
        {exerciseLabel}
      </Text>
      {props.needsRunStart ? null : (
        <Text modifiers={[watchDetailFont, foregroundStyle(mutedColor), ...watchLineModifiers]}>
          {setTrackerLabel || exerciseTrackerLabel}
        </Text>
      )}
      {props.needsRunStart ? (
        <Text modifiers={[font({ size: 14, weight: "bold" }), foregroundStyle(goldColor), lineLimit(2), minimumScaleFactor(0.7)]}>
          Start your run on your phone
        </Text>
      ) : hasSetTimer ? (
        renderCountdown(16, 76, "leading")
      ) : (
        <Text modifiers={[font({ size: 16, weight: "bold" }), foregroundStyle(goldColor), ...watchLineModifiers]}>
          {metricLabel}
        </Text>
      )}
    </VStack>
  );

  const watchTimerLines = (
    <VStack alignment="leading" spacing={0}>
      <Text modifiers={[watchDetailFont, foregroundStyle(mutedColor), ...watchLineModifiers]}>{timerStatusLabel}</Text>
      {renderCountdown(24, 76, "leading")}
      <Text modifiers={[watchDetailFont, foregroundStyle(whiteColor), ...watchLineModifiers]}>
        {completionTarget && !props.isCompletionOnly
          ? `SET ${displayedSetNumber} · ${metricLabel}`
          : exerciseTrackerLabel}
      </Text>
    </VStack>
  );

  const watchRunLines = (
    <VStack alignment="leading" spacing={0}>
      <Text modifiers={[watchDetailFont, foregroundStyle(mutedColor), ...watchLineModifiers]}>
        {isRunPaused ? "PAUSED" : exerciseLabel}
      </Text>
      {renderRunTime(22, 90)}
      {props.runDistance != null ? (
        <Text modifiers={[watchDetailFont, foregroundStyle(whiteColor), ...watchLineModifiers]}>
          {props.runPace != null ? `${props.runDistance} · ${props.runPace}` : props.runDistance}
        </Text>
      ) : null}
    </VStack>
  );

  const renderWatchButton = (
    target: string,
    label: string,
    icon: "checkmark" | "forward.end.fill" | "pause.fill" | "play.fill",
  ) => (
    <Button target={target} modifiers={[buttonStyle("plain"), accessibilityLabel(label)]}>
      <Image
        systemName={icon}
        size={20}
        color={backgroundColor}
        modifiers={[frame({ width: 44, height: 44 }), background(goldColor), cornerRadius(22)]}
      />
    </Button>
  );

  const watchBanner = (
    <HStack
      alignment="center"
      spacing={6}
      modifiers={[
        padding({ horizontal: 10, vertical: 6 }),
        frame({ maxWidth: Infinity, maxHeight: Infinity }),
        background(backgroundColor),
      ]}
    >
      {hasRun ? watchRunLines : hasTimer ? watchTimerLines : watchExerciseLines}
      <Spacer />
      {hasRun
        ? renderWatchButton(runTarget, isRunPaused ? "Resume run" : "Pause run", isRunPaused ? "play.fill" : "pause.fill")
        : hasTimer
        ? renderWatchButton(timerTarget(skipTimerAction), "Skip timer", "forward.end.fill")
        : completionTarget
          ? renderWatchButton(completionTarget, completionButtonLabel, "checkmark")
          : null}
    </HStack>
  );

  return {
    /**
     * Apple Watch Smart Stack, and CarPlay.
     */
    bannerSmall: watchBanner,

    /**
     * Lock Screen Live Activity.
     */
    banner: hasRun ? runBanner : hasTimer ? restBanner : (
      <VStack
        alignment="leading"
        spacing={8}
        modifiers={[
          padding({
            horizontal: 16,
            vertical: 12,
          }),
          background(backgroundColor),
          border({
            color: borderColor,
            width: 1,
          }),
          cornerRadius(18),
        ]}
      >
        {header}

        <VStack alignment="leading" spacing={3}>
          <Text
            modifiers={[
              font({
                size: 18,
                weight: "bold",
              }),
              foregroundStyle(whiteColor),
            ]}
          >
            {exerciseLabel}
          </Text>

          <HStack alignment="center">
            <Text
              modifiers={[
                font({
                  size: 11,
                  family: "JetBrainsMono-Medium",
                }),
                foregroundStyle(mutedColor),
              ]}
            >
              {exerciseTrackerLabel}
            </Text>

            <Spacer />

            <Text
              modifiers={[
                font({
                  size: 11,
                  family: "JetBrainsMono-Medium",
                }),
                foregroundStyle(props.isWorkoutComplete ? goldColor : whiteColor),
              ]}
            >
              {setTrackerLabel}
            </Text>
          </HStack>
        </VStack>

        <HStack alignment="center">
          <VStack alignment="leading" spacing={2}>
            <Text
              modifiers={[
                font({
                  size: 9,
                  family: "JetBrainsMono-Medium",
                }),
                foregroundStyle(mutedColor),
              ]}
            >
              {metricHeaderLabel}
            </Text>

            {hasSetTimer ? (
              renderCountdown(20, 110, "leading")
            ) : (
              <Text
                modifiers={[
                  font({
                    size: props.needsRunStart ? 16 : props.isWorkoutComplete ? 18 : 20,
                    weight: "bold",
                  }),
                  foregroundStyle(props.isWorkoutComplete ? goldColor : whiteColor),
                ]}
              >
                {phoneMetricLabel}
              </Text>
            )}
          </VStack>

          <Spacer />

          {completionTarget ? (
            <Button
              target={completionTarget}
              label={completionButtonLabel}
              systemImage="checkmark"
              modifiers={[buttonStyle("borderedProminent"), controlSize("mini"), tint(goldColor)]}
            />
          ) : null}
        </HStack>
      </VStack>
    ),

    /**
     * Dynamic Island compact leading region.
     */
    compactLeading: <Image systemName={statusIcon} color={goldColor} />,

    /**
     * Dynamic Island compact trailing region.
     */
    compactTrailing: hasRun ? renderRunTime(12, 54, "center") : hasTimer || hasSetTimer ? renderCountdown(12, compactCountdownWidth) : (
      <Text
        timerInterval={{
          lower: timerLowerDate,
          upper: timerUpperDate,
        }}
        countsDown={false}
        pauseTime={timerPauseDate}
        modifiers={[
          font({
            design: "monospaced",
            size: 12,
            weight: "bold",
          }),
          foregroundStyle(props.isPaused ? mutedColor : goldColor),
        ]}
      />
    ),

    /**
     * Dynamic Island minimal region.
     */
    minimal: <Image systemName={statusIcon} color={goldColor} />,

    /**
     * Dynamic Island expanded leading region.
     */
    expandedLeading: (
      <VStack alignment="leading" spacing={2} modifiers={[padding({ all: 8 })]}>
        <Image
          uiImage={props.logoUri}
          modifiers={[
            resizable(),
            widgetAccentedRenderingMode("fullColor"),
            frame({
              width: 105,
              height: 18,
            }),
          ]}
        />

        <Text
          modifiers={[
            font({
              size: 10,
              family: "JetBrainsMono-Medium",
            }),
            foregroundStyle(mutedColor),
          ]}
        >
          {exerciseTrackerLabel}
        </Text>
      </VStack>
    ),

    /**
     * Dynamic Island expanded trailing region.
     */
    expandedTrailing: (
      <VStack alignment="trailing" spacing={2} modifiers={[padding({ all: 8 })]}>
        <Text
          modifiers={[
            font({
              size: 9,
              family: "JetBrainsMono-Medium",
            }),
            foregroundStyle(mutedColor),
          ]}
        >
          DURATION
        </Text>

        <Text
          timerInterval={{
            lower: timerLowerDate,
            upper: timerUpperDate,
          }}
          countsDown={false}
          pauseTime={timerPauseDate}
          modifiers={[
            font({
              design: "monospaced",
              size: 15,
              weight: "bold",
            }),
            foregroundStyle(props.isPaused ? mutedColor : goldColor),
          ]}
        />
      </VStack>
    ),

    /**
     * Dynamic Island expanded bottom region.
     */
    expandedBottom: hasRun ? (
      <VStack alignment="leading" modifiers={[padding({ all: 8 })]}>
        {renderRun(15, 20, 14)}
      </VStack>
    ) : hasTimer ? (
      <VStack alignment="leading" spacing={6} modifiers={[padding({ all: 8 })]}>
        {renderTimerSummary(15)}
        {progressBar}
        {renderTimerControls(20)}
      </VStack>
    ) : (
      <VStack
        alignment="leading"
        spacing={6}
        modifiers={[
          padding({ all: 8 }),
          border({
            color: borderColor,
            width: 1,
          }),
        ]}
      >
        <Text
          modifiers={[
            font({
              size: 15,
              weight: "bold",
            }),
            foregroundStyle(whiteColor),
          ]}
        >
          {exerciseLabel}
        </Text>

        <HStack alignment="center">
          <VStack alignment="leading" spacing={2}>
            <Text
              modifiers={[
                font({
                  size: 9,
                  family: "JetBrainsMono-Medium",
                }),
                foregroundStyle(mutedColor),
              ]}
            >
              {metricHeaderLabel}
            </Text>

            {hasSetTimer ? (
              renderCountdown(13, 80, "leading")
            ) : (
              <Text
                modifiers={[
                  font({
                    size: 13,
                    weight: "bold",
                  }),
                  foregroundStyle(props.isWorkoutComplete ? goldColor : whiteColor),
                ]}
              >
                {phoneMetricLabel}
              </Text>
            )}
          </VStack>

          <Spacer />

          <VStack alignment="trailing" spacing={4}>
            <Text
              modifiers={[
                font({
                  size: 9,
                  family: "JetBrainsMono-Medium",
                }),
                foregroundStyle(props.isWorkoutComplete ? goldColor : mutedColor),
              ]}
            >
              {setTrackerLabel}
            </Text>

            {completionTarget ? (
              <Button
                target={completionTarget}
                label={completionButtonLabel}
                systemImage="checkmark"
                modifiers={[buttonStyle("borderedProminent"), controlSize("mini"), tint(goldColor)]}
              />
            ) : null}
          </VStack>
        </HStack>
      </VStack>
    ),
  };
}

/**
 * The name passed here must match the Live Activity name configured
 * for expo-widgets in app.json or app.config.ts.
 */
export const WorkoutLiveActivity = createLiveActivity("WorkoutLiveActivity", WorkoutLiveActivityView);

export default WorkoutLiveActivity;
