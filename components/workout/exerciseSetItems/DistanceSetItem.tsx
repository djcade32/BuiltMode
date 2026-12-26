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
  containerStyle?: ViewStyle;
  isActive?: boolean;
  autoFocus?: boolean;
  onFocus?: () => void;
  onBlur?: () => void;
};

const getNearestTouchedDistanceAbove = (
  transactions: SetUpdateTransaction[] | null | undefined,
  setIndex: number,
) => {
  if (!transactions) return null;

  return transactions.reduce<SetUpdateTransaction | null>((nearestTransaction, transaction) => {
    const isDistanceTransaction = transaction.metric === "distanceMiles";
    const isAboveCurrentSet = transaction.setIndex < setIndex;

    if (!isDistanceTransaction || !isAboveCurrentSet) {
      return nearestTransaction;
    }

    if (!nearestTransaction || transaction.setIndex > nearestTransaction.setIndex) {
      return transaction;
    }

    return nearestTransaction;
  }, null);
};

const DistanceSetItem = ({
  set,
  setIndex,
  onDeleteSet,
  onEditSet,
  exerciseId,
  exercise,
  usedForBuilding = true,
  setUpdateTransactions,
  setSetUpdateTransactions,
  cascade = true,
  containerStyle,
  isActive = false,
  autoFocus = false,
  onBlur,
  onFocus,
}: Props) => {
  const hasMountedRef = useRef(false);

  const [isDistanceTouched, setIsDistanceTouched] = useState(false);

  // What the user typed, so in-progress text like "1." stays on screen while the saved distance is 1.
  const [distanceText, setDistanceText] = useState(set.distanceMiles?.toString() ?? "0");

  // If the saved distance changed elsewhere (such as filling down from the attempt above), show that instead.
  const distanceInputValue =
    Number(distanceText || 0) === Number(set.distanceMiles ?? 0)
      ? distanceText
      : (set.distanceMiles?.toString() ?? "0");

  const hasDistanceBeenTouched = () => {
    return (
      isDistanceTouched ||
      !!setUpdateTransactions?.some((transaction) => {
        return transaction.setIndex === setIndex && transaction.metric === "distanceMiles";
      })
    );
  };

  useEffect(() => {
    if (setIndex <= 1) return;

    const previousSet = exercise.sets[setIndex - 2];

    if (!previousSet) return;

    const shouldInheritDistance =
      set.distanceMiles === undefined || set.distanceMiles === null || set.distanceMiles === 0;

    if (!shouldInheritDistance) return;

    const nextDistance = Number(previousSet.distanceMiles ?? 0);

    if (set.distanceMiles === nextDistance) return;

    onEditSet(exerciseId, set.id, {
      ...set,
      distanceMiles: nextDistance,
    });
  }, []);

  useEffect(() => {
    if (!hasMountedRef.current) {
      hasMountedRef.current = true;
      return;
    }

    if (!cascade) return;

    if (setIndex <= 1 || !setUpdateTransactions?.length) return;

    if (hasDistanceBeenTouched()) return;

    const nearestTransaction = getNearestTouchedDistanceAbove(setUpdateTransactions, setIndex);

    if (!nearestTransaction) return;

    const nextDistance = Number(nearestTransaction.value || 0);

    if (set.distanceMiles === nextDistance) return;

    onEditSet(exerciseId, set.id, {
      ...set,
      distanceMiles: nextDistance,
    });
  }, [setUpdateTransactions]);

  const handleEditDistance = (text: string) => {
    const value = sanitizeDecimalInput(text);
    setDistanceText(value);
    setIsDistanceTouched(true);

    cascade &&
      setSetUpdateTransactions &&
      setSetUpdateTransactions((currentTransactions) => {
        const existingTransactions = currentTransactions ?? [];

        const transactionsWithoutCurrentDistance = existingTransactions.filter((transaction) => {
          return !(transaction.setIndex === setIndex && transaction.metric === "distanceMiles");
        });

        const updatedTransaction: SetUpdateTransaction = {
          setIndex,
          metric: "distanceMiles",
          value,
        };

        return [updatedTransaction, ...transactionsWithoutCurrentDistance];
      });

    onEditSet(exerciseId, set.id, {
      ...set,
      distanceMiles: Number(value || 0),
    });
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
          ATTEMPT{"\n"}
          {setIndex}
        </ThemedText>
      )}

      <View style={[styles.exerciseSetInputs, !usedForBuilding && styles.workoutInputs]}>
        <Input
          placeholder="0"
          placeholderTextColor={Colors.icon}
          value={distanceInputValue}
          onChangeText={handleEditDistance}
          postText={usedForBuilding ? (exercise.units ?? "mi") : undefined}
          postTextStyle={{ color: Colors.icon, fontSize: 12 }}
          containerStyle={{
            ...styles.setInput,
            ...(!usedForBuilding && { width: SET_COLUMNS.single }),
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
                    ? hasDistanceBeenTouched()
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

export default DistanceSetItem;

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
    width: "100%",
    gap: 2,
    paddingHorizontal: 8,
  },
});
