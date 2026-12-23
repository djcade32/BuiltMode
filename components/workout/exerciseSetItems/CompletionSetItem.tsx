import { ThemedText } from "@/components/themed-text";
import { Border, Colors, Typography } from "@/constants/theme";
import { MaterialIcons } from "@expo/vector-icons";
import { StyleProp, StyleSheet, View, ViewStyle } from "react-native";

type Props = {
  isCompleted?: boolean;
  /** Shown until the activity is finished. */
  hint: string;
  containerStyle?: StyleProp<ViewStyle>;
};

/** The single entry of a "Just Complete It" activity, such as a class. It has nothing to fill in. */
const CompletionSetItem = ({ isCompleted = false, hint, containerStyle }: Props) => (
  <View style={[styles.container, containerStyle]}>
    <MaterialIcons
      name={isCompleted ? "check-circle" : "radio-button-unchecked"}
      size={18}
      color={isCompleted ? Colors.accent.primary : Colors.icon}
    />
    <ThemedText style={[styles.text, isCompleted && { color: Colors.accent.primary }]}>
      {isCompleted ? "Completed" : hint}
    </ThemedText>
  </View>
);

export default CompletionSetItem;

const styles = StyleSheet.create({
  container: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 10,
    backgroundColor: "#1f222888",
    borderRadius: Border.radius.md,
  },
  text: {
    flex: 1,
    color: Colors.icon,
    fontFamily: Typography.family.primary.medium,
    fontSize: 13,
  },
});
