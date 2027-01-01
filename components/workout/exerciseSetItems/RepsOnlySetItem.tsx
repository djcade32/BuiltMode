import Input from "@/components/ui/Input";
import { Colors, Typography } from "@/constants/theme";
import { Exercise, ExerciseSet } from "@/packages/shared/src";
import { Feather } from "@expo/vector-icons";
import React, { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { SetUpdateTransaction } from "../BuildExerciseItem";
import { RepRangeButton } from "../RepRangeSheet";
import { SET_COLUMNS } from "../SetTableHeader";

type Props = {
  exerciseId: string;
  set: ExerciseSet;
  setIndex: number;
  onDeleteSet?: (exerciseId: string, setId: string) => void;
  onEditSet: (exerciseId: string, setId: string, set: ExerciseSet) => void;
  exercise: Exercise;
  usedForBuilding?: boolean;
  /** Opens the rep range sheet. Only used while building. */
  onEditRepRange?: () => void;
  setUpdateTransactions?: SetUpdateTransaction[] | null;
  setSetUpdateTransactions?: React.Dispatch<React.SetStateAction<SetUpdateTransaction[] | null>>;
  cascade?: boolean;
  isActive?: boolean;
  autoFocus?: boolean;
  onFocus?: () => void;
  onBlur?: () => void;
};

const getNearestTouchedRepsAbove = (transactions: SetUpdateTransaction[] | null | undefined, setIndex: number) => {
  if (!transactions) return null;

  return transactions.reduce<SetUpdateTransaction | null>((nearestTransaction, transaction) => {
    const isRepsTransaction = transaction.metric === "reps";
    const isAboveCurrentSet = transaction.setIndex < setIndex;

    if (!isRepsTransaction || !isAboveCurrentSet) {
      return nearestTransaction;
    }

    if (!nearestTransaction || transaction.setIndex > nearestTransaction.setIndex) {
      return transaction;
    }

    return nearestTransaction;
  }, null);
};

const RepsOnlySetItem = ({
  set,
  setIndex,
  onDeleteSet,
  onEditSet,
  exerciseId,
  exercise,
  usedForBuilding = true,
  onEditRepRange,
  setUpdateTransactions,
  setSetUpdateTransactions,
  cascade = true,
  isActive = false,
  autoFocus = false,
  onBlur,
  onFocus,
}: Props) => {
  const { repRange } = exercise;
  const hasMountedRef = useRef(false);

  const [isRepsTouched, setIsRepsTouched] = useState(false);

  const hasRepsBeenTouched = () => {
    return (
      isRepsTouched ||
      !!setUpdateTransactions?.some((transaction) => {
        return transaction.setIndex === setIndex && transaction.metric === "reps";
      })
    );
  };

  useEffect(() => {
    if (setIndex <= 1) return;
    // While logging, an exercise with a rep range starts from last time's reps instead.
    if (repRange && !usedForBuilding) return;

    const previousSet = exercise.sets[setIndex - 2];

    if (!previousSet) return;

    const shouldInheritReps = set.reps === undefined || set.reps === null || set.reps === 0;

    if (!shouldInheritReps) return;

    const nextReps = Number(previousSet.reps ?? 0);

    if (set.reps === nextReps) return;

    onEditSet(exerciseId, set.id, {
      ...set,
      reps: nextReps,
    });
  }, []);

  useEffect(() => {
    if (!hasMountedRef.current) {
      hasMountedRef.current = true;
      return;
    }

    if (!cascade) return;

    if (setIndex <= 1 || !setUpdateTransactions?.length) return;

    if (hasRepsBeenTouched()) return;

    const nearestTransaction = getNearestTouchedRepsAbove(setUpdateTransactions, setIndex);

    if (!nearestTransaction) return;

    const nextReps = Number(nearestTransaction.value || 0);

    if (set.reps === nextReps) return;

    onEditSet(exerciseId, set.id, {
      ...set,
      reps: nextReps,
    });
  }, [setUpdateTransactions]);

  const handleEditReps = (value: string) => {
    setIsRepsTouched(true);

    cascade &&
      setSetUpdateTransactions &&
      setSetUpdateTransactions((currentTransactions) => {
        const existingTransactions = currentTransactions ?? [];

        const transactionsWithoutCurrentReps = existingTransactions.filter((transaction) => {
          return !(transaction.setIndex === setIndex && transaction.metric === "reps");
        });

        const updatedTransaction: SetUpdateTransaction = {
          setIndex,
          metric: "reps",
          value,
        };

        return [updatedTransaction, ...transactionsWithoutCurrentReps];
      });

    onEditSet(exerciseId, set.id, {
      ...set,
      reps: Number(value || 0),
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
    <View style={styles.container}>
      <View style={styles.inputs}>
        {repRange && usedForBuilding ? (
          <RepRangeButton repRange={repRange} width={SET_COLUMNS.single} onPress={onEditRepRange} />
        ) : (
          <Input
            placeholder="0"
            placeholderTextColor={Colors.icon}
            value={(set.reps ?? repRange?.min ?? 0).toString()}
            onChangeText={handleEditReps}
            containerStyle={{
              ...styles.setInput,
              width: SET_COLUMNS.single,
              borderColor: isActive ? "#c6a34a50" : Colors.inputBorder,
            }}
            keyboardType="number-pad"
            onBlur={onBlur}
            onFocus={onFocus}
            autoFocus={autoFocus}
            style={[
              styles.inputText,
              isActive
                ? { color: Colors.accent.primary, fontFamily: Typography.family.primary.semibold }
                : {
                    color: usedForBuilding
                      ? hasRepsBeenTouched()
                        ? Colors.text.primary
                        : Colors.text.secondary
                      : Colors.text.primary,
                  },
            ]}
            selectTextOnFocus
          />
        )}
      </View>

      <View style={{ alignItems: "flex-end" }}>
        {onDeleteSet ? (
          <Pressable onPress={() => handleDeleteSet(exerciseId, set.id)} hitSlop={15}>
            <Feather name="x" size={16} color={Colors.icon} />
          </Pressable>
        ) : (
          <View style={{ width: SET_COLUMNS.remove }} />
        )}
      </View>
    </View>
  );
};

export default RepsOnlySetItem;

const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    alignItems: "center",
    gap: SET_COLUMNS.gap,
  },
  inputs: {
    flexDirection: "row",
    alignItems: "center",
    gap: SET_COLUMNS.gap,
  },
  inputText: {
    textAlign: "center",
  },
  setInput: {
    backgroundColor: Colors.background.primary,
    gap: 2,
    paddingHorizontal: 8,
  },
});
