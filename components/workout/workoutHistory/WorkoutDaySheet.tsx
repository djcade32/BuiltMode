import { ThemedText } from "@/components/themed-text";
import AppBottomSheet, { AppBottomSheetRef } from "@/components/ui/AppBottomSheet";
import WorkoutHistoryCard from "@/components/workout/workoutHistory/WorkoutHistoryCard";
import { Typography } from "@/constants/theme";
import type { Workout } from "@/functions/src/types/workout";
import { BottomSheetScrollView } from "@gorhom/bottom-sheet";
import { useRef } from "react";
import { StyleSheet } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

type Props = {
  title: string;
  workouts: Workout[];
  onSelectWorkout: (workout: Workout) => void;
  onClose: () => void;
};

/** Lists the workouts from a day that had more than one. Mount only while open. */
export default function WorkoutDaySheet({ title, workouts, onSelectWorkout, onClose }: Props) {
  const sheetRef = useRef<AppBottomSheetRef>(null);
  const insets = useSafeAreaInsets();

  const handleSelect = (workout: Workout) => {
    sheetRef.current?.dismiss();
    onSelectWorkout(workout);
  };

  return (
    <AppBottomSheet ref={sheetRef} onClose={onClose}>
      <BottomSheetScrollView
        contentContainerStyle={[styles.content, { paddingBottom: Math.max(insets.bottom, 20) }]}
      >
        <ThemedText style={styles.title}>{title}</ThemedText>
        {workouts.map((workout) => (
          <WorkoutHistoryCard key={workout.sessionId} workout={workout} onPress={handleSelect} />
        ))}
      </BottomSheetScrollView>
    </AppBottomSheet>
  );
}

const styles = StyleSheet.create({
  content: { paddingTop: 6, paddingHorizontal: 20, gap: 12 },
  title: { fontSize: 18, fontFamily: Typography.family.primary.bold, marginBottom: 4 },
});
