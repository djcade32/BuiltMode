import { Border, Colors, Typography } from "@/constants/theme";
import { formatRepRange } from "@/lib/utils/repRange";
import type { RepRange } from "@/packages/shared/src";
import { BottomSheetScrollView } from "@gorhom/bottom-sheet";
import { useRef, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ThemedText } from "../themed-text";
import AppBottomSheet, { AppBottomSheetRef } from "../ui/AppBottomSheet";
import ThemedButton from "../ui/ThemedButton";

const DEFAULT_RANGE: RepRange = { min: 8, max: 12 };
const MAX_REPS = 100;

const PRESETS: RepRange[] = [
  { min: 3, max: 5 },
  { min: 6, max: 8 },
  { min: 8, max: 12 },
  { min: 12, max: 15 },
];

type Props = {
  exerciseName: string;
  repRange?: RepRange;
  /** Called with nothing when the user clears the range. */
  onSave: (repRange: RepRange | undefined) => void;
  onClose: () => void;
};

/** Mount only while open, so canceled edits never survive reopening the sheet. */
const RepRangeSheet = ({ exerciseName, repRange, onSave, onClose }: Props) => {
  const [range, setRange] = useState(repRange ?? DEFAULT_RANGE);
  const insets = useSafeAreaInsets();
  const sheetRef = useRef<AppBottomSheetRef>(null);
  const close = () => sheetRef.current?.dismiss();

  const save = (value: RepRange | undefined) => {
    onSave(value);
    close();
  };

  // Moving one end past the other brings the other along, so the range is always valid.
  const setMin = (min: number) => setRange(({ max }) => ({ min, max: Math.max(min, max) }));
  const setMax = (max: number) => setRange(({ min }) => ({ min: Math.min(min, max), max }));

  return (
    <AppBottomSheet ref={sheetRef} onClose={onClose}>
      <BottomSheetScrollView contentContainerStyle={[styles.content, { paddingBottom: Math.max(insets.bottom, 20) }]}>
        <View style={styles.row}>
          <ThemedText style={styles.title}>Rep Range</ThemedText>
          <Pressable accessibilityRole="button" onPress={close} hitSlop={12}>
            <ThemedText style={styles.accent}>CLOSE</ThemedText>
          </Pressable>
        </View>
        <ThemedText type="defaultSemiBold">{exerciseName}</ThemedText>
        <ThemedText style={styles.muted}>The reps to aim for on every set.</ThemedText>

        <Stepper label="FROM" name="lowest reps" value={range.min} onChange={setMin} />
        <Stepper label="TO" name="highest reps" value={range.max} onChange={setMax} />

        <View style={styles.presets}>
          {PRESETS.map((preset) => {
            const isSelected = preset.min === range.min && preset.max === range.max;
            return (
              <Pressable
                key={preset.min}
                accessibilityRole="button"
                accessibilityLabel={`Aim for ${preset.min} to ${preset.max} reps`}
                accessibilityState={{ selected: isSelected }}
                style={[styles.preset, isSelected && styles.selected]}
                onPress={() => setRange(preset)}
              >
                <ThemedText>{formatRepRange(preset)}</ThemedText>
              </Pressable>
            );
          })}
        </View>

        <ThemedButton title="SAVE REP RANGE" onPress={() => save(range)} />
        {repRange && (
          <Pressable accessibilityRole="button" style={styles.clear} onPress={() => save(undefined)}>
            <ThemedText style={styles.accent}>CLEAR REP RANGE</ThemedText>
          </Pressable>
        )}
      </BottomSheetScrollView>
    </AppBottomSheet>
  );
};

type StepperProps = {
  label: string;
  /** What a screen reader calls the number, such as "lowest reps". */
  name: string;
  value: number;
  onChange: (value: number) => void;
};

const Stepper = ({ label, name, value, onChange }: StepperProps) => (
  <View style={styles.row}>
    <ThemedText style={styles.muted}>{label}</ThemedText>
    <View style={styles.stepper}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Decrease ${name}`}
        disabled={value <= 1}
        style={[styles.control, value <= 1 && styles.disabled]}
        onPress={() => onChange(value - 1)}
      >
        <ThemedText style={styles.controlText}>−</ThemedText>
      </Pressable>
      <ThemedText style={styles.value} accessibilityLabel={`${value} ${name}`}>
        {value}
      </ThemedText>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Increase ${name}`}
        disabled={value >= MAX_REPS}
        style={[styles.control, value >= MAX_REPS && styles.disabled]}
        onPress={() => onChange(value + 1)}
      >
        <ThemedText style={styles.controlText}>+</ThemedText>
      </Pressable>
    </View>
  </View>
);

type RepRangeButtonProps = {
  repRange: RepRange;
  width: number;
  onPress?: () => void;
};

/** Takes the place of the reps input in the builder when the exercise has a range. */
export const RepRangeButton = ({ repRange, width, onPress }: RepRangeButtonProps) => (
  <Pressable
    accessibilityRole="button"
    accessibilityLabel={`Rep range, ${repRange.min} to ${repRange.max}`}
    style={[styles.rangeButton, { width }]}
    onPress={onPress}
  >
    <ThemedText style={styles.rangeButtonText} numberOfLines={1} adjustsFontSizeToFit>
      {formatRepRange(repRange)}
    </ThemedText>
  </Pressable>
);

export default RepRangeSheet;

const styles = StyleSheet.create({
  content: { gap: 14, paddingHorizontal: 20, paddingTop: 12 },
  row: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  title: { fontSize: 20, fontFamily: Typography.family.primary.bold },
  accent: { color: Colors.accent.primary, fontSize: 12 },
  muted: { color: Colors.icon, fontSize: 12 },
  stepper: { flexDirection: "row", alignItems: "center", gap: 12 },
  control: {
    width: 48,
    height: 48,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: Border.radius.md,
    backgroundColor: Colors.background.secondary,
  },
  controlText: { fontSize: 20 },
  disabled: { opacity: 0.4 },
  value: {
    minWidth: 56,
    textAlign: "center",
    fontSize: 28,
    lineHeight: 36,
    fontFamily: Typography.family.primary.bold,
  },
  presets: { flexDirection: "row", gap: 10 },
  preset: {
    flex: 1,
    alignItems: "center",
    paddingVertical: 12,
    borderRadius: Border.radius.md,
    borderWidth: 1,
    borderColor: Colors.inputBorder,
  },
  selected: { borderColor: Colors.accent.primary, backgroundColor: "rgba(198,163,74,0.12)" },
  clear: { alignItems: "center", padding: 12 },
  rangeButton: {
    height: 48,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 6,
    borderRadius: Border.radius.md,
    borderWidth: 1,
    borderColor: Colors.inputBorder,
    backgroundColor: "rgba(198,163,74,0.08)",
  },
  rangeButtonText: { color: Colors.accent.primary, fontSize: 14, textAlign: "center" },
});
