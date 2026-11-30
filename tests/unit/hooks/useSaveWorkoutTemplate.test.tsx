import { useSaveWorkoutTemplate } from "@/hooks/workouts/useSaveWorkoutTemplate";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import { Alert } from "react-native";

const template = { name: "Push Day", workoutType: "strength" as const, exercises: [] };
const conflict = { code: "functions/already-exists", details: { templateId: "existing" } };

beforeEach(() => jest.spyOn(Alert, "alert").mockImplementation(() => {}));
afterEach(() => jest.restoreAllMocks());

test("saves a new template without prompting", async () => {
  const save = jest.fn().mockResolvedValue({ ...template, id: "new" });
  const { result } = renderHook(() => useSaveWorkoutTemplate(save, "u1"));
  expect(await result.current(template)).toMatchObject({ id: "new" });
  expect(Alert.alert).not.toHaveBeenCalled();
});

test.each(["Cancel", "Overwrite"])("%s controls whether an existing template is replaced", async (choice) => {
  const save = jest.fn().mockRejectedValueOnce(conflict).mockResolvedValue({ ...template, id: "existing" });
  const { result } = renderHook(() => useSaveWorkoutTemplate(save, "u1"));
  const pending = result.current(template);
  await waitFor(() => expect(Alert.alert).toHaveBeenCalled());
  // A second tap cannot create another pending save or alert.
  expect(await result.current(template)).toBeNull();
  act(() => jest.mocked(Alert.alert).mock.calls[0][2]!.find((button) => button.text === choice)!.onPress!());
  expect(await pending).toEqual(choice === "Cancel" ? null : { ...template, id: "existing" });
  expect(save).toHaveBeenCalledTimes(choice === "Cancel" ? 1 : 2);
  if (choice === "Overwrite") expect(save).toHaveBeenLastCalledWith(template, "existing");
});

test("dismissal cancels without overwriting", async () => {
  const save = jest.fn().mockRejectedValue(conflict);
  const { result } = renderHook(() => useSaveWorkoutTemplate(save, "u1"));
  const pending = result.current(template);
  await waitFor(() => expect(Alert.alert).toHaveBeenCalled());
  act(() => jest.mocked(Alert.alert).mock.calls[0][3]!.onDismiss!());
  expect(await pending).toBeNull();
  expect(save).toHaveBeenCalledTimes(1);
});

test("errors other than name conflicts reach the screen's existing error handler", async () => {
  const error = new Error("offline");
  const save = jest.fn().mockRejectedValue(error);
  const { result } = renderHook(() => useSaveWorkoutTemplate(save, "u1"));
  await expect(result.current(template)).rejects.toBe(error);
  expect(Alert.alert).not.toHaveBeenCalled();
});

test("confirmation cannot save to a different signed-in account", async () => {
  const save = jest.fn().mockRejectedValue(conflict);
  const { result, rerender } = renderHook<ReturnType<typeof useSaveWorkoutTemplate>, { uid: string }>(
    ({ uid }) => useSaveWorkoutTemplate(save, uid), { initialProps: { uid: "u1" } },
  );
  const pending = result.current(template);
  await waitFor(() => expect(Alert.alert).toHaveBeenCalled());
  rerender({ uid: "u2" });
  act(() => jest.mocked(Alert.alert).mock.calls[0][2]![1].onPress!());
  expect(await pending).toBeNull();
  expect(save).toHaveBeenCalledTimes(1);
});
