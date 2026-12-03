import { Colors, Typography } from "@/constants/theme";
import { StyleSheet, Text, type TextProps } from "react-native";

/** Large text grows less when the user increases the phone's text size. */
function getMaxFontScale(fontSize: number | undefined) {
  const isDisplayText = (fontSize ?? 0) >= Typography.displayFontSizeThreshold;
  return isDisplayText ? Typography.maxFontScale.display : Typography.maxFontScale.default;
}

export type ThemedTextProps = TextProps & {
  type?: "default" | "title" | "defaultSemiBold" | "subtitle" | "link";
  variation?: "primary" | "secondary";
};

export function ThemedText({
  style,
  variation = "primary",
  type = "default",
  ...rest
}: ThemedTextProps) {
  const color = Colors.text[variation];
  const resolvedStyle = StyleSheet.flatten([
    { color },
    type === "default" ? styles.default : undefined,
    type === "title" ? styles.title : undefined,
    type === "defaultSemiBold" ? styles.defaultSemiBold : undefined,
    type === "subtitle" ? styles.subtitle : undefined,
    type === "link" ? styles.link : undefined,
    style,
  ]);

  return (
    <Text
      // Placed before {...rest} so a screen can still pass its own maxFontSizeMultiplier.
      maxFontSizeMultiplier={getMaxFontScale(resolvedStyle.fontSize)}
      style={resolvedStyle}
      {...rest}
    />
  );
}

const styles = StyleSheet.create({
  default: {
    fontSize: Typography.size.sm,
    fontFamily: Typography.family.primary.regular,
  },
  defaultSemiBold: {
    fontSize: Typography.size.sm,
    fontWeight: "600",
    fontFamily: Typography.family.primary.semibold,
  },
  title: {
    fontSize: Typography.size.lg,
    fontWeight: "bold",
    letterSpacing: -1,
    fontFamily: Typography.family.primary.bold,
  },
  subtitle: {
    fontSize: Typography.size.md,
    fontWeight: "bold",
    fontFamily: Typography.family.primary.bold,
  },
  link: {
    fontSize: Typography.size.sm,
    color: Colors.accent.secondary,
    fontFamily: Typography.family.primary.regular,
  },
});
