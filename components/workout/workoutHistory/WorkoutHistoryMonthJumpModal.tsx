import { ThemedText } from "@/components/themed-text";
import { Border, Colors, Typography } from "@/constants/theme";
import { formatWorkoutHistoryMonth } from "@/lib/utils/workoutHistoryMonths";
import { Picker } from "@react-native-picker/picker";
import React, { useState } from "react";
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

type Props = {
  visible: boolean;
  months: string[];
  isLoading: boolean;
  error: string | null;
  isJumping: boolean;
  pagesLoaded: number;
  onClose: () => void;
  onRetry: () => void;
  onSelectMonth: (month: string) => void;
};

export default function WorkoutHistoryMonthJumpModal({
  visible, months, isLoading, error, isJumping, pagesLoaded, onClose, onRetry, onSelectMonth,
}: Props) {
  const insets = useSafeAreaInsets();
  const [selected, setSelected] = useState("");
  const years = [...new Set(months.map((month) => month.slice(0, 4)))];
  const selection = months.includes(selected) ? selected : (months[0] ?? "");
  const year = selection.slice(0, 4);
  const yearMonths = months.filter((month) => month.startsWith(`${year}-`));

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.overlay} onPress={onClose}>
        <Pressable style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 20) }]} onPress={(event) => event.stopPropagation()}>
          <View style={styles.handle} />
          <View style={styles.header}>
            <ThemedText style={styles.title}>Jump to Month</ThemedText>
            <Pressable accessibilityRole="button" onPress={onClose} hitSlop={10}>
              <ThemedText style={styles.action}>{isJumping ? "Cancel" : "Close"}</ThemedText>
            </Pressable>
          </View>
          <ScrollView bounces={false}>
            {isLoading ? (
              <View style={styles.status}>
                <ActivityIndicator color={Colors.accent.primary} />
                <ThemedText style={styles.subtitle}>Finding your workout months…</ThemedText>
              </View>
            ) : (
              <>
                {error && (
                  <View style={styles.status}>
                    <ThemedText style={styles.subtitle}>{error}</ThemedText>
                    {!months.length && <Pressable accessibilityRole="button" onPress={onRetry} style={styles.retry}>
                      <ThemedText style={styles.action}>Try again</ThemedText>
                    </Pressable>}
                  </View>
                )}
                {!!months.length ? (
                  <>
                    <View style={styles.pickers}>
                      <View style={styles.monthPicker}>
                        <ThemedText style={styles.subtitle}>Month</ThemedText>
                        <Picker accessibilityLabel="Month" selectedValue={selection} enabled={!isJumping}
                          onValueChange={(value) => setSelected(value)} style={styles.picker} itemStyle={styles.pickerItem}>
                          {yearMonths.map((month) => <Picker.Item key={month} value={month} label={formatWorkoutHistoryMonth(month).split(" ")[0]} color={Colors.text.primary} />)}
                        </Picker>
                      </View>
                      <View style={styles.yearPicker}>
                        <ThemedText style={styles.subtitle}>Year</ThemedText>
                        <Picker accessibilityLabel="Year" selectedValue={year} enabled={!isJumping}
                          onValueChange={(value) => {
                            const preferred = `${value}-${selection.slice(5)}`;
                            setSelected(months.includes(preferred) ? preferred : months.find((month) => month.startsWith(`${value}-`)) ?? "");
                          }} style={styles.picker} itemStyle={styles.pickerItem}>
                          {years.map((value) => <Picker.Item key={value} value={value} label={value} color={Colors.text.primary} />)}
                        </Picker>
                      </View>
                    </View>
                    {isJumping && <ThemedText style={styles.subtitle} accessibilityLiveRegion="polite">
                      Loading older workouts… {pagesLoaded} {pagesLoaded === 1 ? "page" : "pages"} loaded
                    </ThemedText>}
                    <Pressable accessibilityRole="button" accessibilityState={{ disabled: isJumping || !selection }}
                      disabled={isJumping || !selection} onPress={() => onSelectMonth(selection)}
                      style={[styles.jump, isJumping && styles.disabled]}>
                      <ThemedText style={styles.jumpText}>{isJumping ? "Loading workouts…" : "Jump to Month"}</ThemedText>
                    </Pressable>
                  </>
                ) : !error && <ThemedText style={styles.status}>No workout months available.</ThemedText>}
              </>
            )}
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.55)", justifyContent: "flex-end" },
  sheet: { maxHeight: "85%", backgroundColor: Colors.background.secondary, borderTopLeftRadius: Border.radius.lg,
    borderTopRightRadius: Border.radius.lg, padding: 20, borderWidth: 1, borderColor: Colors.cardBorder },
  handle: { width: 40, height: 4, borderRadius: 2, backgroundColor: Colors.gray, alignSelf: "center", marginBottom: 20 },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 16 },
  title: { fontSize: 18, fontFamily: Typography.family.primary.bold },
  action: { color: Colors.accent.primary, fontFamily: Typography.family.primary.semibold },
  subtitle: { color: Colors.gray, fontSize: 13, textAlign: "center" },
  status: { paddingVertical: 24, gap: 12, alignItems: "center", textAlign: "center" },
  retry: { padding: 12 },
  pickers: { flexDirection: "row", alignItems: "center" },
  monthPicker: { flex: 3 },
  yearPicker: { flex: 2 },
  picker: { color: Colors.text.primary },
  pickerItem: { color: Colors.text.primary, fontSize: 17 },
  jump: { marginTop: 20, padding: 16, borderRadius: Border.radius.md, backgroundColor: Colors.accent.primary, alignItems: "center" },
  jumpText: { color: Colors.background.primary, fontFamily: Typography.family.primary.bold },
  disabled: { opacity: 0.6 },
});
