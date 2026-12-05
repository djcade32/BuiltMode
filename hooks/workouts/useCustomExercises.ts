import { CustomExercise, SaveCustomExerciseRequest } from "@/packages/shared/src/schemas/custom-exercise";
import { getCustomExercises, saveCustomExercise } from "@/services/custom-exercise-service";
import { useUserStore } from "@/stores/user-store";
import { useQuery, useQueryClient } from "@tanstack/react-query";

export function useCustomExercises(uid: string, enabled: boolean) {
  const queryClient = useQueryClient();
  const queryKey = ["custom-exercises", uid];
  const result = useQuery({
    queryKey,
    queryFn: () => getCustomExercises(uid),
    enabled: enabled && !!uid,
    staleTime: 60_000,
    retry: false,
  });
  const save = async (input: SaveCustomExerciseRequest) => {
    if (!uid || useUserStore.getState().user?.uid !== uid) throw new Error("Sign in to save an exercise.");
    const saved = await saveCustomExercise(input);
    if (useUserStore.getState().user?.uid !== uid) throw new Error("Account changed.");
    // Prevent an older read from removing the newly saved option from the cache.
    await queryClient.cancelQueries({ queryKey, exact: true });
    queryClient.setQueryData<CustomExercise[]>(queryKey, (current = []) => [
      ...current.filter((exercise) => exercise.id !== saved.id), saved,
    ]);
    void queryClient.invalidateQueries({ queryKey, exact: true });
    return saved;
  };
  return { exercises: result.data ?? [], isLoading: result.isLoading, error: result.error, refetch: result.refetch, save };
}
