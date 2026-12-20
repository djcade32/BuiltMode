import CrewScreenHeader from "@/components/crews/CrewScreenHeader";
import { ThemedText } from "@/components/themed-text";
import Input from "@/components/ui/Input";
import ThemedButton from "@/components/ui/ThemedButton";
import AddExerciseSheet from "@/components/workout/AddExerciseSheet";
import { Colors, Typography } from "@/constants/theme";
import { crewQueryKeys } from "@/hooks/crews/useMyCrews";
import dayjs from "@/lib/dayjs";
import { getCrewErrorMessage, makePledge } from "@/services/crew-service";
import { useUserStore } from "@/stores/user-store";
import {
  getPledgeExerciseNames,
  getPledgeGoal,
  getSharedPledgeUnits,
  getWeekId,
  PLEDGE_MAX_EXERCISES,
  PLEDGE_WEEKS,
} from "@builtmode/shared";
import type { Exercise, PledgeExercise, PledgeUnit } from "@builtmode/shared";
import { FontAwesome6 } from "@expo/vector-icons";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { Alert, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

/** Builds a pledge from choices instead of free text, so BuiltMode can always track it. */
export default function MakePledgeScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const crewId = id ?? "";
  const router = useRouter();
  const queryClient = useQueryClient();
  const user = useUserStore((state) => state.user);

  const [exercises, setExercises] = useState<PledgeExercise[]>([]);
  const [amountText, setAmountText] = useState("");
  const [chosenUnit, setChosenUnit] = useState<PledgeUnit | null>(null);
  const [timesPerWeek, setTimesPerWeek] = useState(1);
  const [weeks, setWeeks] = useState(4);
  const [isPickerOpen, setIsPickerOpen] = useState(false);

  // A target change that's waiting starts next Monday, the same day as the pledge.
  const weeklyTarget = user?.pendingWeeklyTargetDays ?? user?.weeklyTargetDays ?? 1;
  const startsOn = dayjs(getWeekId(new Date(), user?.homeTimezone ?? "UTC")).add(1, "week").format("dddd, MMM D");

  const units = getSharedPledgeUnits(exercises);
  const unit = chosenUnit && units.includes(chosenUnit) ? chosenUnit : units[0];
  const hasAmount = amountText.trim() !== "" && !!unit;
  const amount = Number(amountText.replace(",", "."));
  const isAmountValid = !hasAmount || amount > 0;
  const minimum = hasAmount && isAmountValid ? { amount, unit } : null;

  const save = useMutation({
    mutationFn: () => makePledge({ crewId, exercises, minimum, timesPerWeek, weeks }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: crewQueryKeys.details(crewId) });
      router.back();
    },
    onError: (failure) => Alert.alert("Couldn't make pledge", getCrewErrorMessage(failure)),
  });

  const addExercises = (added: Exercise[]) => {
    const next = [...exercises];
    for (const { exerciseId, name, metricType } of added) {
      // Only a custom exercise added without saving has no ID.
      if (!exerciseId) Alert.alert("Save this exercise first", "BuiltMode can only track exercises that are saved.");
      else if (!next.some((exercise) => exercise.exerciseId === exerciseId)) next.push({ exerciseId, name, metricType });
    }
    if (next.length > PLEDGE_MAX_EXERCISES) {
      Alert.alert("Too many exercises", `Choose up to ${PLEDGE_MAX_EXERCISES} exercises.`);
    }
    setExercises(next.slice(0, PLEDGE_MAX_EXERCISES));
  };

  const renderChoices = <T extends string | number>(
    options: T[], selected: T | undefined, onSelect: (option: T) => void, getLabel: (option: T) => string,
  ) => (
    <View style={styles.choices}>
      {options.map((option) => (
        <TouchableOpacity
          key={option}
          style={[styles.choice, option === selected && styles.choiceSelected]}
          onPress={() => onSelect(option)}
          accessibilityRole="button"
          accessibilityLabel={getLabel(option)}
          accessibilityState={{ selected: option === selected }}
        >
          <ThemedText style={[styles.choiceText, option === selected && styles.gold]}>{getLabel(option)}</ThemedText>
        </TouchableOpacity>
      ))}
    </View>
  );

  const names = exercises.length > 0 ? getPledgeExerciseNames(exercises) : "…";

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === "ios" ? "padding" : "height"}>
      <SafeAreaView style={styles.screen} edges={["top"]}>
        <CrewScreenHeader title="MAKE A PLEDGE" />
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <View style={styles.preview}>
            <ThemedText style={styles.label}>YOUR PLEDGE</ThemedText>
            <ThemedText style={styles.sentence}>
              I&apos;ll do <ThemedText style={[styles.sentence, styles.gold]}>{names}</ThemedText>,{" "}
              <ThemedText style={[styles.sentence, styles.gold]}>{getPledgeGoal({ minimum, timesPerWeek })}</ThemedText>, for{" "}
              <ThemedText style={[styles.sentence, styles.gold]}>{weeks} weeks</ThemedText>.
            </ThemedText>
          </View>

          <View style={styles.field}>
            <ThemedText style={styles.label}>EXERCISES THAT COUNT</ThemedText>
            <View style={styles.exercises}>
              {exercises.map((exercise) => (
                <TouchableOpacity
                  key={exercise.exerciseId}
                  style={styles.chip}
                  onPress={() => setExercises(exercises.filter((item) => item.exerciseId !== exercise.exerciseId))}
                  accessibilityRole="button"
                  accessibilityLabel={`Remove ${exercise.name}`}
                >
                  <ThemedText style={styles.choiceText}>{exercise.name}</ThemedText>
                  <FontAwesome6 name="xmark" size={12} color={Colors.icon} />
                </TouchableOpacity>
              ))}
              {exercises.length < PLEDGE_MAX_EXERCISES && (
                <TouchableOpacity style={styles.chip} onPress={() => setIsPickerOpen(true)} accessibilityRole="button">
                  <ThemedText style={[styles.choiceText, styles.gold]}>+ Add exercise</ThemedText>
                </TouchableOpacity>
              )}
            </View>
            <ThemedText style={styles.hint}>Doing any one of these counts.</ThemedText>
          </View>

          {exercises.length > 0 && (
            <View style={styles.field}>
              <ThemedText style={styles.label}>AT LEAST, IN ONE WORKOUT (OPTIONAL)</ThemedText>
              {unit ? (
                <>
                  <Input
                    value={amountText}
                    onChangeText={setAmountText}
                    placeholder="Any amount"
                    placeholderTextColor={Colors.icon}
                    keyboardType="decimal-pad"
                    maxLength={6}
                    postText={unit}
                    accessibilityLabel="Minimum amount"
                  />
                  {units.length > 1 && renderChoices(units, unit, setChosenUnit, (option) => option)}
                  {!isAmountValid && <ThemedText style={styles.error}>Enter a number above 0.</ThemedText>}
                </>
              ) : (
                <ThemedText style={styles.hint}>
                  To set a minimum, choose exercises that are all logged the same way, such as by reps.
                </ThemedText>
              )}
            </View>
          )}

          <View style={styles.field}>
            <ThemedText style={styles.label}>DAYS A WEEK</ThemedText>
            {renderChoices(Array.from({ length: weeklyTarget }, (_, index) => index + 1), timesPerWeek, setTimesPerWeek, String)}
            <ThemedText style={styles.hint}>Up to {weeklyTarget}, your weekly target.</ThemedText>
          </View>

          <View style={styles.field}>
            <ThemedText style={styles.label}>HOW LONG</ThemedText>
            {renderChoices(PLEDGE_WEEKS, weeks, setWeeks, (option) => `${option} wks`)}
          </View>
        </ScrollView>

        <View style={styles.footer}>
          <ThemedText style={styles.footerText}>Starts {startsOn}. Your crew will see it, and it can&apos;t be edited.</ThemedText>
          <ThemedButton
            title="MAKE PLEDGE"
            onPress={() => save.mutate()}
            disabled={exercises.length === 0 || !isAmountValid || save.isPending}
            isLoading={save.isPending}
          />
        </View>
        {isPickerOpen && <AddExerciseSheet onClose={() => setIsPickerOpen(false)} onAdd={addExercises} />}
      </SafeAreaView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background.primary },
  content: { paddingHorizontal: 24, paddingTop: 20, paddingBottom: 32, gap: 24 },
  preview: {
    gap: 8,
    padding: 16,
    backgroundColor: Colors.background.secondary,
    borderColor: "rgba(198, 163, 74, 0.4)",
    borderWidth: 1,
    borderRadius: 12,
  },
  label: { fontSize: 11, letterSpacing: 0.5, color: Colors.icon, fontFamily: Typography.family.primary.bold },
  sentence: { fontSize: 17, lineHeight: 25, fontFamily: Typography.family.primary.semibold },
  gold: { color: Colors.accent.primary },
  field: { gap: 10 },
  exercises: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: Colors.background.secondary,
    borderColor: Colors.cardBorder,
    borderWidth: 1,
    borderRadius: 8,
  },
  choices: { flexDirection: "row", gap: 8 },
  choice: {
    flex: 1,
    alignItems: "center",
    paddingVertical: 12,
    backgroundColor: Colors.background.secondary,
    borderColor: Colors.cardBorder,
    borderWidth: 1,
    borderRadius: 8,
  },
  choiceSelected: { borderColor: Colors.accent.primary, backgroundColor: "rgba(211, 174, 75, 0.14)" },
  choiceText: { fontSize: 14, fontFamily: Typography.family.primary.medium },
  hint: { fontSize: 12, color: Colors.text.secondary },
  error: { fontSize: 12, color: Colors.error },
  footer: { gap: 12, paddingHorizontal: 24, paddingVertical: 12 },
  footerText: { fontSize: 12, color: Colors.text.secondary, textAlign: "center" },
});
