import { ThemedText } from "@/components/themed-text";
import { Colors, Typography } from "@/constants/theme";
import type { LastSet } from "@/lib/utils/lastSession";
import { StyleSheet, TouchableOpacity } from "react-native";

type Props = {
  lastSet: LastSet | null;
  isActive: boolean;
  /** Copies the numbers into this set. Omitted when there is nothing to change or they can't be used. */
  onUse?: () => void;
};

/** What the user did on this set last time, or a dash when there is nothing to show. */
const PreviousSet = ({ lastSet, isActive, onUse }: Props) => {
  const usableColor = isActive ? Colors.accent.primary : Colors.text.primary;

  return (
    <TouchableOpacity
      activeOpacity={0.7}
      disabled={!onUse}
      onPress={onUse}
      style={styles.container}
      accessibilityRole={onUse ? "button" : "text"}
      accessibilityLabel={lastSet ? `Previous, ${lastSet.date}: ${lastSet.summary}` : "No previous result"}
      accessibilityHint={onUse ? "Fills in this set with these numbers" : undefined}
    >
      <ThemedText
        style={[styles.text, { color: onUse ? usableColor : Colors.text.secondary }]}
        numberOfLines={1}
        adjustsFontSizeToFit
      >
        {lastSet?.shortSummary ?? "—"}
      </ThemedText>
    </TouchableOpacity>
  );
};

export default PreviousSet;

const styles = StyleSheet.create({
  container: {
    flex: 1,
    height: 48,
    justifyContent: "center",
  },
  text: {
    fontFamily: Typography.family.secondary.regular,
    fontSize: 12,
    lineHeight: 16,
    textAlign: "center",
  },
});
