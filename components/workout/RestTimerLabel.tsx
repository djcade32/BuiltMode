import { Colors } from "@/constants/theme";
import { formatRestDuration } from "@/lib/utils/restTimer";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { StyleSheet, TouchableOpacity, View } from "react-native";
import { ThemedText } from "../themed-text";

type Props = {
  seconds?: number;
  isSuperset?: boolean;
  /** Opens the rest timer. Left out where the rest can't be edited by tapping it. */
  onPress?: () => void;
};

export default function RestTimerLabel({ seconds, isSuperset = false, onPress }: Props) {
  if (seconds === undefined) return null;

  const restBetween = `Rest between ${isSuperset ? "rounds" : "sets"}`;
  const duration = formatRestDuration(seconds);
  const content = (
    <>
      <MaterialCommunityIcons name="timer-outline" size={14} color={Colors.accent.primary} />
      <ThemedText style={styles.text}>
        {restBetween}: <ThemedText style={styles.duration}>{duration}</ThemedText>
      </ThemedText>
    </>
  );

  if (!onPress) return <View style={styles.row}>{content}</View>;

  return (
    <TouchableOpacity
      style={[styles.row, styles.button]}
      activeOpacity={0.7}
      // Smaller on top, so it doesn't cover the rep range button above it.
      hitSlop={{ top: 4, bottom: 12, left: 12, right: 12 }}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${restBetween}, ${duration}. Edit rest timer`}
    >
      {content}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 6 },
  button: { alignSelf: "flex-start" },
  text: { color: Colors.icon, fontSize: 12, flexShrink: 1 },
  duration: { color: Colors.accent.primary, fontSize: 12 },
});
