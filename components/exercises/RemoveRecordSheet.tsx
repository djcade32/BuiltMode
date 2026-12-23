import { ThemedText } from "@/components/themed-text";
import AppBottomSheet, { AppBottomSheetRef } from "@/components/ui/AppBottomSheet";
import ThemedButton from "@/components/ui/ThemedButton";
import { Colors, Typography } from "@/constants/theme";
import { useRecordRemovalPreview } from "@/hooks/workouts/useExerciseStats";
import {
  formatNewRecord,
  formatRecordSet,
  formatShortDate,
  groupRecordsBySet,
  RECORD_LABELS,
  RecordSet,
} from "@/lib/utils/exerciseRecordDisplay";
import type { ExerciseStats } from "@/packages/shared/src/schemas/exerciseStats";
import { BottomSheetScrollView } from "@gorhom/bottom-sheet";
import { useRef, useState } from "react";
import { ActivityIndicator, StyleSheet, TouchableOpacity, View } from "react-native";

type Props = {
  uid: string;
  stats: ExerciseStats;
  isSaving: boolean;
  onConfirm: (set: RecordSet) => void;
  onClose: () => void;
};

/** Picks a PR logged by mistake and shows what replaces it before it is removed. */
export default function RemoveRecordSheet({ uid, stats, isSaving, onConfirm, onClose }: Props) {
  const sheetRef = useRef<AppBottomSheetRef>(null);
  const [selected, setSelected] = useState<RecordSet | null>(null);
  const preview = useRecordRemovalPreview(uid, stats.exerciseId, selected);

  const renderPreview = () => {
    if (!selected) return null;
    if (preview.isFetching) return <ActivityIndicator />;
    if (!preview.data) {
      return (
        <TouchableOpacity onPress={() => void preview.refetch()} accessibilityRole="button">
          <ThemedText style={styles.description}>Couldn’t load your next best set. Tap to try again.</ThemedText>
        </TouchableOpacity>
      );
    }
    return (
      <View style={styles.preview}>
        <ThemedText style={styles.previewTitle}>AFTER REMOVING</ThemedText>
        {selected.types.map((type) => {
          const next = preview.data.records[type];
          return (
            <ThemedText key={type} style={styles.previewText}>
              {`${RECORD_LABELS[type].title}: ${next ? formatNewRecord(type, next) : "None yet"}`}
            </ThemedText>
          );
        })}
      </View>
    );
  };

  return (
    <AppBottomSheet ref={sheetRef} onClose={onClose} dismissible={!isSaving}>
      <BottomSheetScrollView contentContainerStyle={styles.content}>
        <ThemedText style={styles.title}>Remove a PR</ThemedText>
        <ThemedText style={styles.description}>
          For a set logged by mistake. It stops counting toward your PRs and volume, and your next best set takes its
          place. The workout itself won’t change. This can’t be undone.
        </ThemedText>
        <View>
          {groupRecordsBySet(stats.records).map((option) => {
            const isSelected = selected?.sessionId === option.sessionId && selected.setId === option.setId;
            const title = option.types.map((type) => RECORD_LABELS[type].title).join(" + ");
            const date = formatShortDate(new Date(option.record.achievedAt.seconds * 1000));
            return (
              <TouchableOpacity
                key={`${option.sessionId}_${option.setId}`}
                style={styles.row}
                onPress={() => setSelected(option)}
                disabled={isSaving}
                accessibilityRole="radio"
                accessibilityState={{ checked: isSelected }}
                accessibilityLabel={`${title}: ${formatRecordSet(option.record)}`}
              >
                <View style={styles.info}>
                  <ThemedText style={styles.name}>{title}</ThemedText>
                  <ThemedText style={styles.detail}>{`${formatRecordSet(option.record)} · ${date}`}</ThemedText>
                </View>
                <View style={[styles.radio, isSelected && styles.radioSelected]}>
                  {isSelected && <View style={styles.radioDot} />}
                </View>
              </TouchableOpacity>
            );
          })}
        </View>
        {renderPreview()}
        <ThemedButton
          title="Remove PR"
          disabled={!selected || !preview.data || preview.isFetching || isSaving}
          isLoading={isSaving}
          onPress={() => selected && onConfirm(selected)}
        />
        <TouchableOpacity style={styles.cancel} disabled={isSaving} onPress={() => sheetRef.current?.dismiss()}>
          <ThemedText style={styles.cancelText}>Cancel</ThemedText>
        </TouchableOpacity>
      </BottomSheetScrollView>
    </AppBottomSheet>
  );
}

const styles = StyleSheet.create({
  content: { padding: 24, paddingBottom: 40, gap: 14 },
  title: { fontSize: 18, fontFamily: Typography.family.primary.bold },
  description: { fontSize: 13, lineHeight: 19, color: Colors.text.secondary },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10 },
  info: { flex: 1, gap: 2 },
  name: { fontSize: 14, fontFamily: Typography.family.primary.semibold },
  detail: { fontSize: 12, color: Colors.text.secondary },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: Colors.inputBorder,
    justifyContent: "center",
    alignItems: "center",
  },
  radioSelected: { borderColor: Colors.accent.primary },
  radioDot: { width: 12, height: 12, borderRadius: 6, backgroundColor: Colors.accent.primary },
  preview: { gap: 4 },
  previewTitle: { fontSize: 10, letterSpacing: 2, color: Colors.text.secondary },
  previewText: { fontSize: 13, lineHeight: 19 },
  cancel: { alignItems: "center", padding: 8 },
  cancelText: { color: Colors.text.secondary },
});
