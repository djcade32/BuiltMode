import { Colors } from "@/constants/theme";
import { MaterialIcons } from "@expo/vector-icons";
import { StyleSheet, TouchableOpacity } from "react-native";

/** Headers with a centered title put an empty view this wide on the left to balance the button. */
export const SHEET_CLOSE_BUTTON_SIZE = 22;

type Props = { onPress: () => void; disabled?: boolean };

/** The X in the top right corner of every bottom sheet. */
const SheetCloseButton = ({ onPress, disabled = false }: Props) => (
  <TouchableOpacity
    onPress={onPress}
    disabled={disabled}
    style={disabled && styles.disabled}
    // Brings the tap area up to 44 points.
    hitSlop={11}
    accessibilityRole="button"
    accessibilityLabel="Close"
  >
    <MaterialIcons name="close" size={SHEET_CLOSE_BUTTON_SIZE} color={Colors.icon} />
  </TouchableOpacity>
);

export default SheetCloseButton;

const styles = StyleSheet.create({ disabled: { opacity: 0.4 } });
