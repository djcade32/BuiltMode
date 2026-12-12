import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import { Border, Colors, Typography } from "@/constants/theme";
import { ThemedText } from "../themed-text";
import RestTimerLabel from "./RestTimerLabel";

type Props = {
  label: string;
  rounds: number;
  /** The superset's shared rest between rounds, shown under the header when set. */
  restSeconds?: number;
  children: ReactNode;
};

export default function SupersetSummary({ label, rounds, restSeconds, children }: Props) {
  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <MaterialIcons name="link" size={18} color={Colors.accent.primary} />
        <ThemedText style={styles.title}>SUPERSET {label}</ThemedText>
        <ThemedText style={styles.rounds}>{rounds} {rounds === 1 ? "round" : "rounds"}</ThemedText>
      </View>
      {restSeconds !== undefined && (
        <View style={styles.rest}>
          <RestTimerLabel seconds={restSeconds} isSuperset />
        </View>
      )}
      <View style={styles.content}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { borderWidth: 1, borderColor: "rgba(198, 163, 74, 0.4)", borderRadius: Border.radius.md, padding: 12 },
  header: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 6, marginBottom: 12 },
  title: { color: Colors.accent.primary, fontFamily: Typography.family.primary.semibold, fontSize: 12, flexGrow: 1 },
  rounds: { color: Colors.icon, fontSize: 12 },
  rest: { marginTop: -4, marginBottom: 12 },
  content: { gap: 12 },
});
