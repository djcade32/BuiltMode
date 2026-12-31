import { ThemedText } from "@/components/themed-text";
import { Border, Colors, Typography } from "@/constants/theme";
import { FontAwesome5 } from "@expo/vector-icons";
import { Children, Fragment, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";

type SettingsSectionProps = {
  title?: string;
  /** Extra information shown in a box under the rows. */
  note?: string;
  children: ReactNode;
};

/** A titled card of settings rows with a line between each row. Rows that are null or false are left out. */
export default function SettingsSection({ title, note, children }: SettingsSectionProps) {
  const rows = Children.toArray(children);

  return (
    <View style={styles.section}>
      {title ? <ThemedText style={styles.title} accessibilityRole="header">{title}</ThemedText> : null}
      <View style={styles.card}>
        {rows.map((row, index) => (
          <Fragment key={index}>
            {index > 0 ? <View style={styles.separator} /> : null}
            {row}
          </Fragment>
        ))}
      </View>
      {note ? (
        <View style={styles.note}>
          <FontAwesome5 name="info-circle" size={12} color={Colors.accent.secondary} />
          <ThemedText style={styles.noteText}>{note}</ThemedText>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 8 },
  title: { fontFamily: Typography.family.secondary.medium, fontSize: 10, color: Colors.icon },
  card: {
    borderRadius: Border.radius.md,
    backgroundColor: Colors.background.secondary,
    borderColor: Colors.cardBorder,
    borderWidth: 1,
    alignItems: "center",
  },
  separator: { backgroundColor: Colors.cardBorder, height: 1, width: "90%" },
  note: {
    flexDirection: "row",
    gap: 5,
    borderColor: Colors.cardBorder,
    backgroundColor: "#15181c49",
    padding: 16,
    borderRadius: Border.radius.md,
    borderWidth: 1,
  },
  noteText: { fontSize: 10, color: Colors.icon, flexShrink: 1, lineHeight: 18 },
});
