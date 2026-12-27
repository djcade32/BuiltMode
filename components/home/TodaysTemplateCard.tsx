import { ThemedText } from "@/components/themed-text";
import ThemedButton from "@/components/ui/ThemedButton";
import { Border, Colors, Typography } from "@/constants/theme";
import { useTodaysTemplate } from "@/hooks/workouts/useScheduledTemplates";
import { useWorkoutStore } from "@/stores/workout-store";
import { useRouter } from "expo-router";
import { StyleSheet, View } from "react-native";

/** Offers the template the user set for today. Shows nothing on other days or after training. */
export default function TodaysTemplateCard() {
  const router = useRouter();
  const { setInitialWorkout } = useWorkoutStore();
  const template = useTodaysTemplate();
  if (!template) return null;

  const { name, exercises, workoutType, notes } = template;

  const handleStart = () => {
    setInitialWorkout({ name, exercises, workoutType: workoutType ?? "other", notes });
    router.push("/(protected)/(tabs)/(workout)/confirmWorkout");
  };

  return (
    <View style={styles.card}>
      <View style={styles.info}>
        <ThemedText style={styles.label}>TODAY</ThemedText>
        <ThemedText style={styles.name} numberOfLines={2}>{name}</ThemedText>
        <ThemedText style={styles.count}>
          {exercises.length} {exercises.length === 1 ? "exercise" : "exercises"}
        </ThemedText>
      </View>
      <ThemedButton
        title="START"
        fontSize={14}
        style={styles.button}
        textStyle={styles.buttonText}
        accessibilityLabel={`Start ${name}`}
        onPress={handleStart}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 20,
    backgroundColor: Colors.background.secondary,
    borderColor: Colors.cardBorder,
    borderWidth: 1,
    borderRadius: 12,
  },
  info: { flex: 1, gap: 4 },
  label: {
    fontFamily: Typography.family.secondary.regular,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 2.4,
    color: Colors.icon,
  },
  name: { fontFamily: Typography.family.primary.bold, fontSize: 18 },
  count: { fontFamily: Typography.family.secondary.regular, fontSize: 12, color: Colors.gray },
  // Outlined so it does not compete with the solid LOG WORKOUT button below it.
  button: {
    backgroundColor: "transparent",
    borderColor: Colors.accent.primary,
    borderWidth: 1,
    borderRadius: Border.radius.md,
    paddingVertical: 12,
    shadowOpacity: 0,
    elevation: 0,
  },
  buttonText: { color: Colors.accent.primary },
});
