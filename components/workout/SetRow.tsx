import { ThemedText } from "@/components/themed-text";
import { Colors, Typography } from "@/constants/theme";
import type { LastSet } from "@/lib/utils/lastSession";
import type { ReactNode } from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import PreviousSet from "./PreviousSet";
import SetCheckmark from "./SetCheckmark";
import { SET_COLUMNS, SET_LABEL_WIDTHS, type SetLabel } from "./SetTableHeader";

type Props = {
  setLabel: SetLabel;
  setNumber: number;
  lastSet: LastSet | null;
  onUseLastSet?: () => void;
  isActive?: boolean;
  isCompleted?: boolean;
  style?: StyleProp<ViewStyle>;
  /** The set's inputs. */
  children: ReactNode;
};

/** One row under SetTableHeader: the set number, the previous result, then the inputs. */
const SetRow = ({
  setLabel,
  setNumber,
  lastSet,
  onUseLastSet,
  isActive = false,
  isCompleted = false,
  style,
  children,
}: Props) => (
  <View style={[styles.container, style]}>
    <View style={[styles.numberColumn, { width: SET_LABEL_WIDTHS[setLabel] }]}>
      {isCompleted ? (
        <SetCheckmark />
      ) : (
        <ThemedText style={styles.number}>{setNumber}</ThemedText>
      )}
    </View>
    <PreviousSet lastSet={lastSet} isActive={isActive} onUse={isCompleted ? undefined : onUseLastSet} />
    {children}
  </View>
);

export default SetRow;

const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    alignItems: "center",
    gap: SET_COLUMNS.gap,
  },
  numberColumn: {
    alignItems: "center",
  },
  number: {
    color: Colors.icon,
    fontFamily: Typography.family.secondary.regular,
    fontSize: 14,
    letterSpacing: 0.6,
    lineHeight: 20,
  },
});
