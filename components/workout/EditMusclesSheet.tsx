import { ThemedText } from "@/components/themed-text";
import AppBottomSheet, { AppBottomSheetRef } from "@/components/ui/AppBottomSheet";
import SheetCloseButton from "@/components/ui/SheetCloseButton";
import ThemedButton from "@/components/ui/ThemedButton";
import MusclePicker from "@/components/workout/MusclePicker";
import type { MuscleGroup } from "@/constants/exercises";
import { Colors, Typography } from "@/constants/theme";
import { MAX_MAIN_MUSCLES, type CustomExercise } from "@/packages/shared/src/schemas/custom-exercise";
import { BottomSheetScrollView } from "@gorhom/bottom-sheet";
import { useEffect, useRef, useState } from "react";
import { Alert, StyleSheet, View } from "react-native";

type Props = {
  exercise: CustomExercise;
  onSave: (muscles: MuscleGroup[]) => Promise<unknown>;
  /** Called once the sheet has finished closing, after a save or a cancel. */
  onClose: () => void;
};

/** Changes the main muscles of a saved exercise. Mount only while open. */
export default function EditMusclesSheet({ exercise, onSave, onClose }: Props) {
  const sheetRef = useRef<AppBottomSheetRef>(null);
  const mounted = useRef(true);
  const [muscles, setMuscles] = useState<MuscleGroup[]>(exercise.mainMuscles ?? []);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const handleSave = async () => {
    setIsSaving(true);
    try {
      await onSave(muscles);
      sheetRef.current?.dismiss();
    } catch {
      // Switching accounts closes the sheet, so there is nothing to retry.
      if (!mounted.current) return;
      setIsSaving(false);
      Alert.alert("Unable to save muscles", "Please check your connection and try again.");
    }
  };

  return (
    <AppBottomSheet ref={sheetRef} onClose={onClose} dismissible={!isSaving}>
      <BottomSheetScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.container}>
        <View style={styles.header}>
          <View style={styles.titles}>
            <ThemedText style={styles.title}>Main muscles</ThemedText>
            <ThemedText style={styles.detail}>{exercise.name}</ThemedText>
          </View>
          <SheetCloseButton onPress={() => sheetRef.current?.dismiss()} disabled={isSaving} />
        </View>
        <MusclePicker selected={muscles} onChange={setMuscles} disabled={isSaving} />
        <ThemedText style={styles.detail}>
          {`Pick up to ${MAX_MAIN_MUSCLES}. Past workouts with this exercise will count too.`}
        </ThemedText>
        <ThemedButton title="SAVE" onPress={() => { void handleSave(); }} disabled={isSaving} isLoading={isSaving} />
      </BottomSheetScrollView>
    </AppBottomSheet>
  );
}

const styles = StyleSheet.create({
  container: { paddingTop: 6, paddingHorizontal: 20, paddingBottom: 28, gap: 20 },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: 16 },
  titles: { flex: 1, gap: 2 },
  title: { fontSize: 20, lineHeight: 26, fontFamily: Typography.family.primary.bold, color: Colors.text.primary },
  detail: { fontSize: 14, lineHeight: 20, color: Colors.icon },
});
