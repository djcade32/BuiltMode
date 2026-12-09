import { Colors } from "@/constants/theme";
import { formatRestDuration } from "@/lib/utils/restTimer";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { View } from "react-native";
import { ThemedText } from "../themed-text";

export default function RestTimerLabel({
  seconds,
  isSuperset = false,
}: {
  seconds?: number;
  isSuperset?: boolean;
}) {
  if (seconds === undefined) return null;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
      <MaterialCommunityIcons name="timer-outline" size={14} color={Colors.accent.primary} />
      <ThemedText style={{ color: Colors.icon, fontSize: 12, flexShrink: 1 }}>
        Rest between {isSuperset ? "rounds" : "sets"}:{" "}
        <ThemedText style={{ color: Colors.accent.primary, fontSize: 12 }}>
          {formatRestDuration(seconds)}
        </ThemedText>
      </ThemedText>
    </View>
  );
}
