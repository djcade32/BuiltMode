import { ThemedText } from "@/components/themed-text";
import EditMusclesSheet from "@/components/workout/EditMusclesSheet";
import { Colors, Typography } from "@/constants/theme";
import { useCustomExercises } from "@/hooks/workouts/useCustomExercises";
import { firstLetterToUpperCase } from "@/lib/utils/string";
import { CustomExercise } from "@/packages/shared/src/schemas/custom-exercise";
import { useUserStore } from "@/stores/user-store";
import { FontAwesome6 } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, SectionList, StyleSheet, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

const metricLabels = {
  weight_reps: "Weight + Reps",
  weight_distance: "Weight + Distance",
  reps_only: "Reps Only",
  duration: "Duration",
  distance: "Distance",
  completion: "Completion Only",
};

export default function CreatedExercises() {
  const uid = useUserStore((state) => state.user?.uid ?? "");
  return <CreatedExercisesContent key={uid} uid={uid} />;
}

function CreatedExercisesContent({ uid }: { uid: string }) {
  const library = useCustomExercises(uid, true);
  const router = useRouter();
  const mounted = useRef(true);
  const [editing, setEditing] = useState<CustomExercise | null>(null);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const isCurrent = () => mounted.current && useUserStore.getState().user?.uid === uid;
  const remove = async (exercise: CustomExercise) => {
    if (!isCurrent()) return;
    try { await library.remove(exercise.id); }
    catch {
      if (isCurrent()) Alert.alert("Unable to delete exercise", "Please check your connection and try again.", [
        { text: "Cancel", style: "cancel" },
        { text: "Retry", onPress: () => { void remove(exercise); } },
      ]);
    }
  };
  const confirmDelete = (exercise: CustomExercise) => Alert.alert(
    "Delete this saved exercise?",
    `“${exercise.name}” will be removed from your exercise list. Existing workouts and templates won’t change.`,
    [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: () => { void remove(exercise); } },
    ],
  );
  const sections = (["strength", "conditioning", "cardio", "recovery"] as const).map((type) => ({
    title: type.toUpperCase(),
    data: library.exercises.filter((exercise) => exercise.type === type).sort((a, b) => a.name.localeCompare(b.name)),
  })).filter((section) => section.data.length > 0);

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Back" onPress={() => router.back()} style={styles.button}>
          <FontAwesome6 name="arrow-left" size={18} color={Colors.icon} />
        </TouchableOpacity>
        <ThemedText style={styles.title}>Created Exercises</ThemedText>
      </View>
      {library.isLoading ? <ActivityIndicator accessibilityLabel="Loading created exercises" color={Colors.icon} /> : library.error ? (
        <View style={styles.messageContainer}>
          <ThemedText style={styles.message}>Unable to load created exercises.</ThemedText>
          <TouchableOpacity accessibilityRole="button" onPress={() => { void library.refetch(); }} style={styles.button}>
            <ThemedText style={{ color: Colors.accent.primary }}>Try Again</ThemedText>
          </TouchableOpacity>
        </View>
      ) : (
        <SectionList
          sections={sections}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.list}
          stickySectionHeadersEnabled={false}
          ListEmptyComponent={<ThemedText style={styles.message}>You haven’t created any saved exercises yet. Create one from Add Exercise during a workout or while building one.</ThemedText>}
          renderSectionHeader={({ section }) => <ThemedText style={styles.section}>{section.title}</ThemedText>}
          renderItem={({ item }) => (
            <View style={styles.row}>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityHint="Changes its main muscles"
                onPress={() => setEditing(item)}
                style={styles.identity}
              >
                <ThemedText>{item.name}</ThemedText>
                <ThemedText style={styles.metric}>
                  {`${metricLabels[item.metricType]} · `}
                  {item.mainMuscles?.length
                    ? item.mainMuscles.map(firstLetterToUpperCase).join(", ")
                    : <ThemedText style={styles.addMuscles}>Add muscles</ThemedText>}
                </ThemedText>
              </TouchableOpacity>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={`Delete ${item.name}, ${metricLabels[item.metricType]}`}
                accessibilityState={{ disabled: library.isDeleting }}
                disabled={library.isDeleting}
                onPress={() => confirmDelete(item)}
                style={[styles.button, { opacity: library.isDeleting ? 0.4 : 1 }]}
              >
                <FontAwesome6 name="trash-can" size={18} color={Colors.error} />
              </TouchableOpacity>
            </View>
          )}
        />
      )}
      {editing ? (
        <EditMusclesSheet
          exercise={editing}
          // Saving the same name, type and metric updates the exercise instead of adding another.
          onSave={(mainMuscles) =>
            library.save({ name: editing.name, type: editing.type, metricType: editing.metricType, mainMuscles })}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background.primary },
  header: { flexDirection: "row", alignItems: "center", padding: 20, gap: 14 },
  title: { fontSize: 20, fontFamily: Typography.family.primary.bold, flexShrink: 1 },
  button: { padding: 12, minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" },
  list: { padding: 20, paddingBottom: 40 },
  section: { color: Colors.accent.primary, fontSize: 12, letterSpacing: 1, marginTop: 16, marginBottom: 12 },
  row: { flexDirection: "row", alignItems: "center", padding: 16, backgroundColor: Colors.background.secondary, borderRadius: 12, gap: 12, marginBottom: 12 },
  identity: { flex: 1, gap: 5 },
  metric: { color: Colors.icon, fontSize: 12, lineHeight: 16 },
  addMuscles: { color: Colors.accent.primary, fontSize: 12, lineHeight: 16, fontFamily: Typography.family.primary.semibold },
  messageContainer: { padding: 20, alignItems: "center" },
  message: { textAlign: "center", color: Colors.icon },
});
