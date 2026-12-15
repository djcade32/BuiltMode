import { ThemedText } from "@/components/themed-text";
import Input from "@/components/ui/Input";
import { Colors, Typography } from "@/constants/theme";
import { CREW_DESCRIPTION_MAX_LENGTH, CREW_NAME_MAX_LENGTH } from "@builtmode/shared";
import { StyleSheet, View } from "react-native";

type Props = {
  name: string;
  description: string;
  onChangeName: (name: string) => void;
  onChangeDescription: (description: string) => void;
  editable?: boolean;
};

/** The crew name and description fields, with character counters. Used by Create and Edit. */
export default function CrewForm({ name, description, onChangeName, onChangeDescription, editable = true }: Props) {
  return (
    <View style={styles.container}>
      <View style={styles.field}>
        <View style={styles.labelRow}>
          <ThemedText style={styles.label}>CREW NAME</ThemedText>
          <ThemedText style={styles.counter}>{name.length}/{CREW_NAME_MAX_LENGTH}</ThemedText>
        </View>
        <Input
          accessibilityLabel="Crew name"
          placeholder="The Iron Crew"
          placeholderTextColor={Colors.icon}
          value={name}
          onChangeText={onChangeName}
          maxLength={CREW_NAME_MAX_LENGTH}
          editable={editable}
          returnKeyType="next"
        />
      </View>

      <View style={styles.field}>
        <View style={styles.labelRow}>
          <ThemedText style={styles.label}>DESCRIPTION (OPTIONAL)</ThemedText>
          <ThemedText style={styles.counter}>{description.length}/{CREW_DESCRIPTION_MAX_LENGTH}</ThemedText>
        </View>
        <Input
          accessibilityLabel="Crew description"
          placeholder="What keeps this crew going?"
          placeholderTextColor={Colors.icon}
          value={description}
          onChangeText={onChangeDescription}
          maxLength={CREW_DESCRIPTION_MAX_LENGTH}
          editable={editable}
          multiline
          containerStyle={styles.descriptionContainer}
          style={styles.description}
        />
      </View>
    </View>
  );
}

/** True when the name, once trimmed, is long enough to save. */
export function isValidCrewName(name: string): boolean {
  return name.trim().length > 0;
}

const styles = StyleSheet.create({
  container: { gap: 20 },
  field: { gap: 8 },
  labelRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  label: { fontSize: 12, letterSpacing: 0.35, color: Colors.icon, fontFamily: Typography.family.primary.bold },
  counter: { fontSize: 11, color: Colors.icon, fontFamily: Typography.family.secondary.regular },
  descriptionContainer: { height: 88, alignItems: "flex-start" },
  description: { height: "100%", textAlignVertical: "top", paddingTop: 12 },
});
