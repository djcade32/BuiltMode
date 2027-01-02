import { Border, Colors } from "@/constants/theme";
import { Feather } from "@expo/vector-icons";
import { StyleSheet, View } from "react-native";

/** Takes the place of a set's number once the set is completed. */
const SetCheckmark = () => (
  <View style={styles.box}>
    <Feather name="check" size={12} color={Colors.accent.primary} />
  </View>
);

export default SetCheckmark;

const styles = StyleSheet.create({
  box: {
    width: 20,
    height: 20,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "#c6a34a38",
    borderRadius: Border.radius.md,
  },
});
