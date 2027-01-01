import type { HomeWidgetState } from "@/lib/utils/widgetState";
import { Capsule, Circle, HStack, Image, Spacer, Text, VStack, ZStack } from "@expo/ui/swift-ui";
import {
  accessibilityElement,
  accessibilityLabel,
  background,
  containerBackground,
  font,
  foregroundStyle,
  frame,
  lineLimit,
  minimumScaleFactor,
  padding,
  strokeBorder,
} from "@expo/ui/swift-ui/modifiers";
import { createWidget, type WidgetEnvironment } from "expo-widgets";

/**
 * The last four weeks of workouts. The medium size adds this week's progress.
 *
 * Runs outside the app, so it can only use its props, Expo UI components and values defined inside it.
 * That is why the progress column repeats part of WeeklyTargetWidget.
 */
function WorkoutCalendarWidgetView(props: HomeWidgetState, environment: WidgetEnvironment) {
  "widget";

  // The gallery can ask for a preview before the app has saved any data.
  const isEmpty = !props.status || props.status === "empty";
  const isFullColor = (environment.widgetRenderingMode ?? "fullColor") === "fullColor";
  const isMedium = environment.widgetFamily === "systemMedium";
  const isBlue = props.status === "practice" || props.status === "deload";

  const backgroundColor = "#0F1113";
  const whiteColor = "#FFFFFF";
  const mutedColor = isFullColor ? "#9CA3AF" : "#FFFFFFB3";
  const goldColor = isFullColor ? "#C6A34A" : whiteColor;
  const filledColor = isFullColor && isBlue ? "#4A6C8C" : goldColor;
  // Tinted widgets keep only transparency, so empty bars and days must be see-through there.
  const unfilledColor = isFullColor ? "#2A2E35" : "#FFFFFF40";

  // Day numbers sit on the circles, so tinted widgets need both circles see-through to keep them readable.
  const trainedColor = isFullColor ? goldColor : "#FFFFFF66";
  const trainedTextColor = isFullColor ? backgroundColor : whiteColor;
  const untrainedColor = isFullColor ? "#1F2228" : "#FFFFFF1F";
  const cellSize = 17;

  const cells = (props.calendarCells || "").split("");
  const weekRows = Array.from({ length: Math.ceil(cells.length / 7) }, (_, row) => row);
  const activeDaysLabel = `Trained ${cells.filter((cell) => cell === "1").length} days in the last 4 weeks`;
  const streakLabel = `${props.streakWeeks}-week streak`;
  const weekLabel = `${props.activeDays} of ${props.targetDays} days this week. ${props.detail}. ${streakLabel}`;

  // Gray without a streak, so the flame always means one is running.
  const flame = <Image systemName="flame.fill" size={11} color={props.streakWeeks > 0 ? goldColor : mutedColor} />;

  const weekdayRow = (
    <HStack key="weekdays" spacing={2}>
      {["M", "T", "W", "T", "F", "S", "S"].map((day, index) => (
        <Text
          key={index}
          modifiers={[font({ size: 10, weight: "semibold" }), foregroundStyle(mutedColor), frame({ width: cellSize })]}
        >
          {day}
        </Text>
      ))}
    </HStack>
  );

  const dayRows = weekRows.map((row) => (
    <HStack key={row} spacing={2}>
      {cells.slice(row * 7, row * 7 + 7).map((cell, column) => (
        <ZStack key={column} modifiers={[frame({ width: cellSize, height: cellSize })]}>
          <Circle
            modifiers={[
              foregroundStyle(cell === "1" ? trainedColor : cell === "0" ? untrainedColor : "#00000000"),
              frame({ width: cellSize, height: cellSize }),
            ]}
          />
          {row * 7 + column === props.todayCell && cell !== "1" ? (
            <Circle
              modifiers={[
                foregroundStyle("#00000000"),
                frame({ width: cellSize, height: cellSize }),
                strokeBorder({ color: goldColor, style: { lineWidth: 1.5 }, shape: "circle" }),
              ]}
            />
          ) : null}
          <Text
            modifiers={[
              font({ size: 9, weight: "semibold" }),
              foregroundStyle(cell === "1" ? trainedTextColor : mutedColor),
              lineLimit(1),
            ]}
          >
            {cell === "-" ? "" : `${props.calendarDays[row * 7 + column]}`}
          </Text>
        </ZStack>
      ))}
    </HStack>
  ));

  // Must be one list: widgets don't draw a list placed next to another element.
  const calendar = <VStack spacing={4}>{[weekdayRow, ...dayRows]}</VStack>;

  const thisWeek = (
    <VStack
      alignment="leading"
      spacing={0}
      modifiers={[frame({ maxWidth: Infinity, maxHeight: Infinity, alignment: "topLeading" })]}
    >
      <Text modifiers={[font({ size: 11, weight: "medium", design: "monospaced" }), foregroundStyle(mutedColor), lineLimit(1)]}>
        {props.title}
      </Text>
      <Spacer />
      <VStack alignment="leading" spacing={10}>
        <HStack alignment="firstTextBaseline" spacing={4}>
          <Text
            modifiers={[
              font({ size: 44, weight: "heavy" }),
              foregroundStyle(props.status === "met" ? goldColor : whiteColor),
            ]}
          >
            {`${props.activeDays}`}
          </Text>
          <Text modifiers={[font({ size: 20, weight: "semibold" }), foregroundStyle(mutedColor)]}>
            {`/ ${props.targetDays}`}
          </Text>
        </HStack>
        <HStack spacing={4}>
          {Array.from({ length: props.targetDays || 0 }, (_, index) => (
            <Capsule
              key={index}
              modifiers={[
                foregroundStyle(index < props.activeDays ? filledColor : unfilledColor),
                frame({ height: 6 }),
              ]}
            />
          ))}
        </HStack>
        <VStack alignment="leading" spacing={2}>
          <Text
            modifiers={[
              font({ size: 13, weight: "semibold" }),
              foregroundStyle(whiteColor),
              minimumScaleFactor(0.7),
              lineLimit(1),
            ]}
          >
            {props.detail}
          </Text>
          {props.status === "practice" ? null : (
            <HStack spacing={4}>
              {flame}
              <Text modifiers={[font({ size: 12 }), foregroundStyle(mutedColor), lineLimit(1)]}>{streakLabel}</Text>
            </HStack>
          )}
        </VStack>
      </VStack>
    </VStack>
  );

  return (
    <HStack
      spacing={20}
      modifiers={[
        // The small size needs the room for readable day numbers.
        padding({ all: isMedium ? 16 : 8 }),
        frame({ maxWidth: Infinity, maxHeight: Infinity }),
        // iOS 16 has no container background. In tinted mode a solid background would hide the content.
        ...(isFullColor ? [background(backgroundColor)] : []),
        containerBackground(backgroundColor, "widget"),
        accessibilityElement("ignore"),
        accessibilityLabel(
          isEmpty
            ? "Open BuiltMode to see your workouts"
            : isMedium
              ? `${weekLabel}. ${activeDaysLabel}`
              : activeDaysLabel,
        ),
      ]}
    >
      {isEmpty ? (
        <Text modifiers={[font({ size: 15, weight: "semibold" }), foregroundStyle(whiteColor)]}>
          Open BuiltMode to see your workouts
        </Text>
      ) : null}
      {!isEmpty && isMedium ? thisWeek : null}
      {isEmpty ? null : calendar}
    </HStack>
  );
}

/** The name must match the widget in app.json and ios/ExpoWidgetsTarget/WorkoutCalendarWidget.swift. */
export default createWidget("WorkoutCalendarWidget", WorkoutCalendarWidgetView);
