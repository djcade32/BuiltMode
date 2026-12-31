import type { HomeWidgetState } from "@/lib/utils/widgetState";
import { AccessoryWidgetBackground, Capsule, HStack, Image, Spacer, Text, VStack, ZStack } from "@expo/ui/swift-ui";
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
} from "@expo/ui/swift-ui/modifiers";
import { createWidget, type WidgetEnvironment } from "expo-widgets";

/**
 * This week's progress on the Home Screen and Lock Screen.
 *
 * Runs outside the app, so it can only use its props, Expo UI components and values defined inside it.
 */
function WeeklyTargetWidgetView(props: HomeWidgetState, environment: WidgetEnvironment) {
  "widget";

  // The gallery can ask for a preview before the app has saved any data.
  const isEmpty = !props.status || props.status === "empty";
  const isFullColor = (environment.widgetRenderingMode ?? "fullColor") === "fullColor";
  const isBlue = props.status === "practice" || props.status === "deload";

  const backgroundColor = "#0F1113";
  const whiteColor = "#FFFFFF";
  const mutedColor = isFullColor ? "#9CA3AF" : "#FFFFFFB3";
  const goldColor = isFullColor ? "#C6A34A" : whiteColor;
  const filledColor = isFullColor && isBlue ? "#4A6C8C" : goldColor;
  // Tinted and Lock Screen widgets keep only transparency, so empty bars must be see-through there.
  const unfilledColor = isFullColor ? "#2A2E35" : "#FFFFFF40";

  const weeksLabel = props.streakWeeks === 1 ? "week" : "weeks";
  const streakLabel = `${props.streakWeeks}-week streak`;
  const progressLabel = `${props.activeDays} of ${props.targetDays} days`;

  // Gray without a streak, so the flame always means one is running.
  const flame = <Image systemName="flame.fill" size={11} color={props.streakWeeks > 0 ? goldColor : mutedColor} />;

  const bars = (
    <HStack spacing={4}>
      {Array.from({ length: props.targetDays || 0 }, (_, index) => (
        <Capsule
          key={index}
          modifiers={[foregroundStyle(index < props.activeDays ? filledColor : unfilledColor), frame({ height: 6 })]}
        />
      ))}
    </HStack>
  );

  if (environment.widgetFamily === "accessoryCircular") {
    return (
      <ZStack
        modifiers={[
          containerBackground("#00000000", "widget"),
          accessibilityElement("ignore"),
          accessibilityLabel(isEmpty ? "Open BuiltMode" : streakLabel),
        ]}
      >
        <AccessoryWidgetBackground />
        <VStack spacing={0}>
          {flame}
          <Text modifiers={[font({ size: 20, weight: "bold" }), minimumScaleFactor(0.6), lineLimit(1)]}>
            {isEmpty ? "–" : `${props.streakWeeks}`}
          </Text>
          <Text modifiers={[font({ size: 10, weight: "medium" })]}>{isEmpty ? "weeks" : weeksLabel}</Text>
        </VStack>
      </ZStack>
    );
  }

  if (environment.widgetFamily === "accessoryRectangular") {
    return (
      <VStack
        alignment="leading"
        spacing={5}
        modifiers={[
          containerBackground("#00000000", "widget"),
          frame({ maxWidth: Infinity, maxHeight: Infinity, alignment: "leading" }),
          accessibilityElement("ignore"),
          accessibilityLabel(isEmpty ? "Open BuiltMode" : `${progressLabel}. ${props.detail}. ${streakLabel}`),
        ]}
      >
        <Text modifiers={[font({ size: 15, weight: "bold" }), lineLimit(1)]}>
          {isEmpty ? "BuiltMode" : progressLabel}
        </Text>
        {isEmpty ? null : bars}
        <HStack spacing={4}>
          {isEmpty || props.status === "active" ? null : flame}
          <Text modifiers={[font({ size: 12 }), foregroundStyle(mutedColor), minimumScaleFactor(0.7), lineLimit(1)]}>
            {isEmpty ? "Open to see your week" : props.status === "active" ? props.detail : streakLabel}
          </Text>
        </HStack>
      </VStack>
    );
  }

  return (
    <VStack
      alignment="leading"
      spacing={0}
      modifiers={[
        padding({ all: 16 }),
        frame({ maxWidth: Infinity, maxHeight: Infinity, alignment: "topLeading" }),
        // iOS 16 has no container background. In tinted mode a solid background would hide the content.
        ...(isFullColor ? [background(backgroundColor)] : []),
        containerBackground(backgroundColor, "widget"),
        accessibilityElement("ignore"),
        accessibilityLabel(
          isEmpty ? "Open BuiltMode to see your week" : `${progressLabel}. ${props.detail}. ${streakLabel}`,
        ),
      ]}
    >
      <Text modifiers={[font({ size: 11, weight: "medium", design: "monospaced" }), foregroundStyle(mutedColor), lineLimit(1)]}>
        {isEmpty ? "BUILTMODE" : props.title}
      </Text>
      <Spacer />
      {isEmpty ? (
        <Text modifiers={[font({ size: 15, weight: "semibold" }), foregroundStyle(whiteColor)]}>
          Open BuiltMode to see your week
        </Text>
      ) : (
        <VStack alignment="leading" spacing={10}>
          <HStack alignment="firstTextBaseline" spacing={4}>
            <Text
              modifiers={[
                font({ size: 44, weight: "heavy" }),
                foregroundStyle(props.status === "met" ? filledColor : whiteColor),
              ]}
            >
              {`${props.activeDays}`}
            </Text>
            <Text modifiers={[font({ size: 20, weight: "semibold" }), foregroundStyle(mutedColor)]}>
              {`/ ${props.targetDays}`}
            </Text>
          </HStack>
          {bars}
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
      )}
    </VStack>
  );
}

/** The name must match the widget in app.json and ios/ExpoWidgetsTarget/WeeklyTargetWidget.swift. */
export default createWidget("WeeklyTargetWidget", WeeklyTargetWidgetView);
