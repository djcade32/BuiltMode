import { ThemedText } from "@/components/themed-text";
import Input from "@/components/ui/Input";
import { Border, Colors, Typography } from "@/constants/theme";
import { sanitizeDecimalInput } from "@/lib/utils/decimalInput";
import { Exercise, ExerciseSet } from "@/packages/shared/src";
import { Feather } from "@expo/vector-icons";
import React, { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, View, ViewStyle } from "react-native";
import { SetUpdateTransaction } from "../BuildExerciseItem";
import { SET_COLUMNS } from "../SetTableHeader";

type Props = {
  exerciseId: string;
  set: ExerciseSet;
  setIndex: number;
  onDeleteSet?: (exerciseId: string, setId: string) => void;
  onEditSet: (exerciseId: string, setId: string, set: ExerciseSet) => void;
  exercise: Exercise;
  usedForBuilding?: boolean;
  setUpdateTransactions?: SetUpdateTransaction[] | null;
  setSetUpdateTransactions?: React.Dispatch<React.SetStateAction<SetUpdateTransaction[] | null>>;
  cascade?: boolean;
  isActive?: boolean;
  containerStyle?: ViewStyle;
  autoFocus?: boolean;
  onFocus?: () => void;
  onBlur?: () => void;
};

type CascadingMetric = "weight" | "reps";

const CASCADING_METRICS: CascadingMetric[] = ["weight", "reps"];

const getNearestTouchedMetricAbove = (
  transactions: SetUpdateTransaction[] | null,
  metric: CascadingMetric,
  setIndex: number,
) => {
  if (!transactions) return null;

  return transactions.reduce<SetUpdateTransaction | null>((nearestTransaction, transaction) => {
    const isSameMetric = transaction.metric === metric;
    const isAboveCurrentSet = transaction.setIndex < setIndex;

    if (!isSameMetric || !isAboveCurrentSet) {
      return nearestTransaction;
    }

    if (!nearestTransaction || transaction.setIndex > nearestTransaction.setIndex) {
      return transaction;
    }

    return nearestTransaction;
  }, null);
};

const WeightAndRepsSetItem = ({
  exerciseId,
  set,
  setIndex,
  onEditSet,
  onDeleteSet,
  exercise,
  usedForBuilding = true,
  setUpdateTransactions,
  setSetUpdateTransactions,
  cascade = true,
  isActive = false,
  containerStyle,
  autoFocus = false,
  onBlur,
  onFocus,
}: Props) => {
  const hasMountedRef = useRef(false);

  const [touchedMetrics, setTouchedMetrics] = useState<Record<CascadingMetric, boolean>>({
    weight: false,
    reps: false,
  });

  // What the user typed, so in-progress text like "42." stays on screen while the saved weight is 42.
  const [weightText, setWeightText] = useState(set.weight?.toString() ?? "0");

  // If the saved weight changed elsewhere (such as filling down from the set above), show that instead.
  const weightInputValue =
    Number(weightText || 0) === Number(set.weight ?? 0) ? weightText : (set.weight?.toString() ?? "0");

  const hasMetricBeenTouched = (metric: CascadingMetric) => {
    return (
      touchedMetrics[metric] ||
      !!setUpdateTransactions?.some((transaction) => {
        return transaction.setIndex === setIndex && transaction.metric === metric;
      })
    );
  };

  useEffect(() => {
    if (setIndex <= 1) return;

    const previousSet = exercise.sets[setIndex - 2];

    if (!previousSet) return;

    const shouldInheritWeight = set.weight === undefined || set.weight === null || set.weight === 0;
    const shouldInheritReps = set.reps === undefined || set.reps === null || set.reps === 0;

    if (!shouldInheritWeight && !shouldInheritReps) return;

    const updatedSet: ExerciseSet = {
      ...set,
      weight: shouldInheritWeight ? Number(previousSet.weight ?? 0) : set.weight,
      reps: shouldInheritReps ? Number(previousSet.reps ?? 0) : set.reps,
    };

    if (updatedSet.weight === set.weight && updatedSet.reps === set.reps) return;

    onEditSet(exerciseId, set.id, updatedSet);
  }, []);

  useEffect(() => {
    if (!hasMountedRef.current) {
      hasMountedRef.current = true;
      return;
    }

    if (!cascade) return;

    if (setIndex <= 1 || !setUpdateTransactions?.length) return;

    let updatedSet: ExerciseSet = { ...set };
    let hasChanges = false;

    CASCADING_METRICS.forEach((metric) => {
      if (hasMetricBeenTouched(metric)) return;

      const nearestTransaction = getNearestTouchedMetricAbove(setUpdateTransactions, metric, setIndex);

      if (!nearestTransaction) return;

      const nextValue = Number(nearestTransaction.value || 0);

      if (updatedSet[metric] === nextValue) return;

      updatedSet = {
        ...updatedSet,
        [metric]: nextValue,
      };

      hasChanges = true;
    });

    if (!hasChanges) return;

    onEditSet(exerciseId, set.id, updatedSet);
  }, [setUpdateTransactions]);

  const handleEditMetric = (metric: CascadingMetric, value: string) => {
    setTouchedMetrics((currentTouchedMetrics) => ({
      ...currentTouchedMetrics,
      [metric]: true,
    }));

    cascade &&
      setSetUpdateTransactions &&
      setSetUpdateTransactions((currentTransactions) => {
        const existingTransactions = currentTransactions ?? [];

        const transactionsWithoutCurrentMetric = existingTransactions.filter((transaction) => {
          return !(transaction.setIndex === setIndex && transaction.metric === metric);
        });

        const updatedTransaction: SetUpdateTransaction = {
          setIndex,
          metric,
          value,
        };

        return [updatedTransaction, ...transactionsWithoutCurrentMetric];
      });

    onEditSet(exerciseId, set.id, {
      ...set,
      [metric]: Number(value || 0),
    });
  };

  const handleEditWeight = (weight: string) => {
    const cleanWeight = sanitizeDecimalInput(weight);
    setWeightText(cleanWeight);
    handleEditMetric("weight", cleanWeight);
  };

  const handleEditReps = (reps: string) => {
    handleEditMetric("reps", reps);
  };

  const handleDeleteSet = (exerciseId: string, id: string) => {
    if (!onDeleteSet) return;

    onDeleteSet(exerciseId, id);

    cascade &&
      setSetUpdateTransactions &&
      setSetUpdateTransactions((currentTransactions) => {
        if (!currentTransactions) return currentTransactions;

        return currentTransactions
          .filter((transaction) => transaction.setIndex !== setIndex)
          .map((transaction) => {
            if (transaction.setIndex < setIndex) {
              return transaction;
            }

            return {
              ...transaction,
              setIndex: transaction.setIndex - 1,
            };
          });
      });
  };

  return (
    <View style={[styles.exerciseSetContainer, containerStyle]}>
      {usedForBuilding && (
        <ThemedText style={styles.exerciseSetSetText}>
          SET{"\n"}
          {setIndex}
        </ThemedText>
      )}

      <View style={[styles.exerciseSetInputs, !usedForBuilding && styles.workoutInputs]}>
        <Input
          placeholder="0"
          placeholderTextColor={Colors.icon}
          value={weightInputValue}
          onChangeText={handleEditWeight}
          postText={usedForBuilding ? (exercise.units ?? "lbs") : undefined}
          postTextStyle={{ color: Colors.icon, fontSize: 12 }}
          containerStyle={{
            ...styles.setInput,
            ...styles.weightInput,
            ...(!usedForBuilding && { width: SET_COLUMNS.weight }),
            borderColor: isActive ? "#c6a34a50" : Colors.inputBorder,
          }}
          keyboardType="decimal-pad"
          onBlur={onBlur}
          onFocus={onFocus}
          autoFocus={autoFocus}
          style={[
            !usedForBuilding && styles.workoutInputText,
            isActive
              ? { color: Colors.accent.primary, fontFamily: Typography.family.primary.semibold }
              : {
                  color: usedForBuilding
                    ? hasMetricBeenTouched("weight")
                      ? Colors.text.primary
                      : Colors.text.secondary
                    : Colors.text.primary,
                },
          ]}
          selectTextOnFocus
        />

        {usedForBuilding && <ThemedText style={{ color: Colors.icon }}>|</ThemedText>}

        <Input
          placeholder="0"
          placeholderTextColor={Colors.icon}
          value={set.reps?.toString() ?? "0"}
          onChangeText={handleEditReps}
          postText={usedForBuilding ? "reps" : undefined}
          postTextStyle={{ color: Colors.icon, fontSize: 12 }}
          containerStyle={{
            ...styles.setInput,
            ...(!usedForBuilding && { width: SET_COLUMNS.reps }),
            borderColor: isActive ? "#c6a34a50" : Colors.inputBorder,
          }}
          keyboardType="number-pad"
          onBlur={onBlur}
          onFocus={onFocus}
          style={[
            !usedForBuilding && styles.workoutInputText,
            isActive
              ? { color: Colors.accent.primary, fontFamily: Typography.family.primary.semibold }
              : {
                  color: usedForBuilding
                    ? hasMetricBeenTouched("reps")
                      ? Colors.text.primary
                      : Colors.text.secondary
                    : Colors.text.primary,
                },
          ]}
          selectTextOnFocus
        />
      </View>

      <View style={{ alignItems: "flex-end" }}>
        {onDeleteSet ? (
          <Pressable onPress={() => handleDeleteSet(exerciseId, set.id)} hitSlop={15}>
            <Feather name="x" size={16} color={Colors.icon} />
          </Pressable>
        ) : (
          <View style={{ width: 16 }} />
        )}
      </View>
    </View>
  );
};

export default WeightAndRepsSetItem;

const styles = StyleSheet.create({
  exerciseSetContainer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-around",
    backgroundColor: "#1f222888",
    borderRadius: Border.radius.md,
    padding: 10,
    gap: 10,
  },
  exerciseSetSetText: {
    color: Colors.icon,
    fontFamily: Typography.family.secondary.regular,
    fontSize: 12,
    letterSpacing: 0.6,
    lineHeight: 16,
  },
  exerciseSetInputs: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
  },
  // In a workout the card gives each input its own column.
  workoutInputs: {
    flex: 0,
    gap: SET_COLUMNS.gap,
  },
  workoutInputText: {
    textAlign: "center",
  },
  setInput: {
    backgroundColor: Colors.background.primary,
    width: 85,
    gap: 2,
    paddingHorizontal: 8,
  },
  // A little wider than reps so decimal weights like 137.5 fit without being cut off.
  weightInput: {
    width: 92,
  },
});
