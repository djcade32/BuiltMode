import { getCustomExercises, saveCustomExercise } from "@/services/custom-exercise-service";
import { useUserStore } from "@/stores/user-store";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BottomSheetModal } from "@gorhom/bottom-sheet";
import { Alert, SectionList } from "react-native";
import { v4 as uuidv4 } from "uuid";
import type { CustomExercise } from "@/packages/shared/src/schemas/custom-exercise";
jest.mock("@/services/custom-exercise-service", () => ({ getCustomExercises: jest.fn(), saveCustomExercise: jest.fn() }));
import AddExerciseSheet from "@/components/workout/AddExerciseSheet";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react-native";

jest.unmock("@/components/workout/AddExerciseSheet");
jest.unmock("@/components/ui/ThemedButton");

const onAdd = jest.fn();
const onClose = jest.fn();
let client: QueryClient;
let saved: CustomExercise[];
// The screens mount the sheet only while it is open.
const sheet = (open = true) => <QueryClientProvider client={client}>{open && <AddExerciseSheet onClose={() => onClose()} onAdd={(exercises) => onAdd(exercises)} />}</QueryClientProvider>;
beforeEach(() => {
  jest.clearAllMocks();
  saved = [];
  let id = 0;
  jest.mocked(uuidv4).mockImplementation(() => `unique-${++id}` as any);
  useUserStore.setState({ user: { uid: "exercise-owner" } as any });
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  jest.mocked(getCustomExercises).mockImplementation(async () => saved);
  jest.mocked(saveCustomExercise).mockImplementation(async (input) => {
    const exercise = { ...input, id: "saved-1" };
    saved = [exercise];
    return exercise;
  });
  jest.spyOn(Alert, "alert").mockImplementation(() => {});
});
afterEach(() => { cleanup(); client.clear(); jest.restoreAllMocks(); });

test("keeps the create button mounted across parent updates and opens the form", () => {
  const view = render(sheet());
  fireEvent.changeText(screen.getByPlaceholderText("Search exercises"), "Custom cable press");
  const button = screen.getByRole("button", { name: "CREATE EXERCISE" });
  // Stopwatch ticks recreate the parent's callbacks while a finger can still be down.
  for (let tick = 0; tick < 5; tick += 1) view.rerender(sheet());
  expect(screen.getByRole("button", { name: "CREATE EXERCISE" }) === button).toBe(true);
  fireEvent.press(button);
  expect(screen.getByText("NEW EXERCISE")).toBeTruthy();
  expect(screen.getByPlaceholderText("e.g., Cable Tricep Pushdowns").props.value).toBe("Custom cable press");
  expect(onAdd).not.toHaveBeenCalled();
});

test("creates the named exercise and resets the sheet when reopened", async () => {
  const view = render(sheet());
  fireEvent.changeText(screen.getByPlaceholderText("Search exercises"), "  Custom carry  ");
  fireEvent.press(screen.getByRole("button", { name: "CREATE EXERCISE" }));
  fireEvent.press(screen.getByText("Distance"));
  fireEvent.press(screen.getByRole("button", { name: "SAVE & ADD EXERCISE" }));
  await waitFor(() => expect(onAdd).toHaveBeenCalledTimes(1));
  expect(onAdd).toHaveBeenCalledWith([expect.objectContaining({ name: "Custom carry", metricType: "distance", units: "mi", sets: expect.any(Array) })]);
  expect(onAdd.mock.calls[0][0][0].sets).toHaveLength(3);
  expect(onClose).toHaveBeenCalledTimes(1);
  view.rerender(sheet(false));
  view.rerender(sheet());
  expect(screen.queryByText("NEW EXERCISE")).toBeNull();
  expect(screen.getByPlaceholderText("Search exercises").props.value).toBe("");
});

test("selects several exercises across searches, shows the count, and adds them in tap order", () => {
  render(sheet());
  const search = screen.getByPlaceholderText("Search exercises");
  fireEvent.changeText(search, "Incline Bench");
  fireEvent.press(screen.getByText("Incline Bench Press"));
  fireEvent.changeText(search, "Decline Bench");
  fireEvent.press(screen.getByText("Decline Bench Press"));
  expect(screen.getByText("2 selected")).toBeTruthy();

  // Tapping a selected exercise again removes it.
  fireEvent.changeText(search, "Bench Press");
  fireEvent.press(screen.getByText("Incline Bench Press"));
  expect(screen.getByText("1 selected")).toBeTruthy();
  fireEvent.press(screen.getByText("Incline Bench Press"));

  fireEvent.press(screen.getByRole("button", { name: "ADD 2 EXERCISES" }));
  expect(onAdd).toHaveBeenCalledTimes(1);
  expect(onAdd.mock.calls[0][0].map((exercise: { name: string }) => exercise.name)).toEqual([
    "Decline Bench Press",
    "Incline Bench Press",
  ]);
  expect(onClose).toHaveBeenCalledTimes(1);
});

test("clears the selection and hides the add button", () => {
  render(sheet());
  fireEvent.changeText(screen.getByPlaceholderText("Search exercises"), "Decline Bench");
  fireEvent.press(screen.getByText("Decline Bench Press"));
  fireEvent.press(screen.getByText("Clear"));
  expect(screen.queryByText("1 selected")).toBeNull();
  expect(screen.queryByRole("button", { name: "ADD 1 EXERCISE" })).toBeNull();
});

test("filters by main muscle, together with the search, and keeps the selection", () => {
  render(sheet());
  const search = screen.getByPlaceholderText("Search exercises");
  fireEvent.changeText(search, "Decline Bench");
  fireEvent.press(screen.getByText("Decline Bench Press"));

  // Bench presses only help the triceps, so they aren't triceps exercises.
  fireEvent.changeText(search, "Bench");
  fireEvent.press(screen.getByRole("button", { name: "Triceps exercises" }));
  expect(screen.queryByText("Bench Press")).toBeNull();
  expect(screen.getByRole("button", { name: "Triceps exercises", selected: true })).toBeTruthy();
  expect(screen.getByText("1 selected")).toBeTruthy();

  fireEvent.press(screen.getByRole("button", { name: "Chest exercises" }));
  expect(screen.getByText("Bench Press")).toBeTruthy();
});

test("saves the muscles picked for a new exercise, up to three", async () => {
  render(sheet());
  fireEvent.changeText(screen.getByPlaceholderText("Search exercises"), "Landmine thruster");
  fireEvent.press(screen.getByRole("button", { name: "CREATE EXERCISE" }));
  for (const muscle of ["Quads", "Shoulders", "Core", "Glutes"]) {
    fireEvent.press(screen.getByRole("checkbox", { name: muscle }));
  }
  expect(screen.getByRole("checkbox", { name: "Glutes", checked: false, disabled: true })).toBeTruthy();
  fireEvent.press(screen.getByRole("button", { name: "SAVE & ADD EXERCISE" }));
  await waitFor(() => expect(saveCustomExercise).toHaveBeenCalledWith(
    expect.objectContaining({ name: "Landmine thruster", mainMuscles: ["quads", "shoulders", "core"] })));
});

test("finds a saved exercise by the muscles picked for it", async () => {
  saved = [{ id: "custom", name: "Barn Door Row", type: "strength", metricType: "weight_reps", mainMuscles: ["back"] }];
  render(sheet());
  fireEvent.changeText(screen.getByPlaceholderText("Search exercises"), "Barn Door Row");
  await screen.findByText("Saved • Weight + Reps • Back");
  fireEvent.press(screen.getByRole("button", { name: "Back exercises" }));
  expect(screen.getByText("Barn Door Row")).toBeTruthy();
  fireEvent.press(screen.getByRole("button", { name: "Chest exercises" }));
  expect(screen.queryByText("Barn Door Row")).toBeNull();
});

test("lists the muscles under an exercise's name", () => {
  render(sheet());
  fireEvent.changeText(screen.getByPlaceholderText("Search exercises"), "Incline Bench Press");
  expect(screen.getByText("Chest · also Triceps, Shoulders")).toBeTruthy();
});

test("offers to show all muscles before creating an exercise when the filter hides every match", () => {
  render(sheet());
  fireEvent.changeText(screen.getByPlaceholderText("Search exercises"), "Leg Extension");
  fireEvent.press(screen.getByRole("button", { name: "Chest exercises" }));
  expect(screen.getByText("No chest exercises match")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "CREATE EXERCISE" })).toBeNull();

  fireEvent.press(screen.getByRole("button", { name: "SHOW ALL MUSCLES" }));
  expect(screen.getByText("Leg Extension")).toBeTruthy();
});

test("adds a custom exercise together with the ones already selected", async () => {
  render(sheet());
  const search = screen.getByPlaceholderText("Search exercises");
  fireEvent.changeText(search, "Decline Bench");
  fireEvent.press(screen.getByText("Decline Bench Press"));
  fireEvent.changeText(search, "Custom sled push");
  fireEvent.press(screen.getByRole("button", { name: "CREATE EXERCISE" }));
  fireEvent.press(screen.getByRole("button", { name: "SAVE & ADD EXERCISE" }));
  await waitFor(() => expect(onAdd).toHaveBeenCalledTimes(1));
  expect(onAdd.mock.calls[0][0].map((exercise: { name: string }) => exercise.name)).toEqual([
    "Decline Bench Press",
    "Custom sled push",
  ]);
});


test("saved options are appended to their category, searchable, and reused with fresh sets", async () => {
  saved = [{ id: "custom", name: "Custom Carry", type: "conditioning", metricType: "distance" }];
  const view = render(sheet());
  await waitFor(() => expect(view.UNSAFE_getByType(SectionList).props.sections
    .find((section: any) => section.title === "CONDITIONING").data.at(-1).name).toBe("Custom Carry"));
  fireEvent.changeText(screen.getByPlaceholderText("Search exercises"), "Custom Carry");
  fireEvent.press(screen.getByText("Custom Carry"));
  fireEvent.press(screen.getByRole("button", { name: "ADD 1 EXERCISE" }));
  const first = onAdd.mock.calls[0][0][0];
  expect(first).toMatchObject({ name: "Custom Carry", metricType: "distance", units: "mi" });
  expect(first.sets).toHaveLength(3);
  view.rerender(sheet(false));
  view.rerender(sheet());
  fireEvent.changeText(screen.getByPlaceholderText("Search exercises"), "Custom Carry");
  fireEvent.press(screen.getByText("Custom Carry"));
  fireEvent.press(screen.getByRole("button", { name: "ADD 1 EXERCISE" }));
  const second = onAdd.mock.calls[1][0][0];
  expect(second.id).not.toBe(first.id);
  expect(second.sets[0].id).not.toBe(first.sets[0].id);
  expect(Object.keys(second.sets[0])).toEqual(["id"]);
  expect(saveCustomExercise).not.toHaveBeenCalled();
});

test("a failed save offers explicit add without saving", async () => {
  jest.mocked(saveCustomExercise).mockRejectedValue(new Error("Offline"));
  render(sheet());
  fireEvent.changeText(screen.getByPlaceholderText("Search exercises"), "Custom carry");
  fireEvent.press(screen.getByRole("button", { name: "CREATE EXERCISE" }));
  fireEvent.press(screen.getByRole("button", { name: "SAVE & ADD EXERCISE" }));
  await waitFor(() => expect(Alert.alert).toHaveBeenCalled());
  expect(onAdd).not.toHaveBeenCalled();
  const buttons = jest.mocked(Alert.alert).mock.calls[0][2]!;
  act(() => buttons.find((button) => button.text === "Add Without Saving")!.onPress!());
  expect(onAdd).toHaveBeenCalledTimes(1);
});

test("rapid taps save once, and closing prevents a late save from modifying the workout", async () => {
  let resolve!: (exercise: CustomExercise) => void;
  jest.mocked(saveCustomExercise).mockReturnValue(new Promise((done) => { resolve = done; }));
  const view = render(sheet());
  fireEvent.changeText(screen.getByPlaceholderText("Search exercises"), "Custom carry");
  fireEvent.press(screen.getByRole("button", { name: "CREATE EXERCISE" }));
  const button = screen.getByRole("button", { name: "SAVE & ADD EXERCISE" });
  act(() => { fireEvent.press(button); fireEvent.press(button); });
  expect(saveCustomExercise).toHaveBeenCalledTimes(1);
  view.rerender(sheet(false));
  await act(async () => resolve({ id: "one", name: "Custom carry", type: "strength", metricType: "weight_reps" }));
  expect(onAdd).not.toHaveBeenCalled();
});

test("the sheet can't be swiped or backdropped away while a new exercise saves", async () => {
  let resolve!: (exercise: CustomExercise) => void;
  jest.mocked(saveCustomExercise).mockReturnValue(new Promise((done) => { resolve = done; }));
  const view = render(sheet());
  const isDismissible = () => view.UNSAFE_getByType(BottomSheetModal).props.enablePanDownToClose;
  expect(isDismissible()).toBe(true);
  fireEvent.changeText(screen.getByPlaceholderText("Search exercises"), "Custom carry");
  fireEvent.press(screen.getByRole("button", { name: "CREATE EXERCISE" }));
  fireEvent.press(screen.getByRole("button", { name: "SAVE & ADD EXERCISE" }));
  expect(isDismissible()).toBe(false);
  await act(async () => resolve({ id: "one", name: "Custom carry", type: "strength", metricType: "weight_reps" }));
  expect(onAdd).toHaveBeenCalledTimes(1);
  expect(onClose).toHaveBeenCalledTimes(1);
});

test("same-name options with different metrics remain independently selectable", async () => {
  saved = [
    { id: "one", name: "Custom carry", type: "strength", metricType: "weight_reps" },
    { id: "two", name: "Custom carry", type: "strength", metricType: "duration" },
  ];
  render(sheet());
  fireEvent.changeText(screen.getByPlaceholderText("Search exercises"), "Custom carry");
  await waitFor(() => expect(screen.getAllByText("Custom carry")).toHaveLength(2));
  screen.getAllByText("Custom carry").forEach((row) => fireEvent.press(row));
  fireEvent.press(screen.getByRole("button", { name: "ADD 2 EXERCISES" }));
  expect(onAdd.mock.calls[0][0].map((exercise: any) => exercise.metricType)).toEqual(["weight_reps", "duration"]);
});

test("switching accounts hides the old library and ignores its pending save", async () => {
  saved = [{ id: "old", name: "Owner's Carry", type: "conditioning", metricType: "distance" }];
  let resolve!: (exercise: CustomExercise) => void;
  jest.mocked(saveCustomExercise).mockReturnValue(new Promise((done) => { resolve = done; }));
  render(sheet());
  fireEvent.changeText(screen.getByPlaceholderText("Search exercises"), "Owner's Carry");
  await screen.findByText("Owner's Carry");
  fireEvent.changeText(screen.getByPlaceholderText("Search exercises"), "New custom carry");
  fireEvent.press(screen.getByRole("button", { name: "CREATE EXERCISE" }));
  fireEvent.press(screen.getByRole("button", { name: "SAVE & ADD EXERCISE" }));
  saved = [];
  act(() => useUserStore.setState({ user: { uid: "another-owner" } as any }));
  await act(async () => resolve({ id: "late", name: "New custom carry", type: "strength", metricType: "weight_reps" }));
  expect(onAdd).not.toHaveBeenCalled();
  expect(Alert.alert).not.toHaveBeenCalled();
  fireEvent.changeText(screen.getByPlaceholderText("Search exercises"), "Owner's Carry");
  expect(screen.queryByText("Owner's Carry")).toBeNull();
  expect(client.getQueryData(["custom-exercises", "another-owner"])).not.toEqual(expect.arrayContaining([expect.objectContaining({ id: "late" })]));
});

test("retry saves successfully without losing the entered definition", async () => {
  jest.mocked(saveCustomExercise).mockRejectedValueOnce(new Error("Offline"));
  render(sheet());
  fireEvent.changeText(screen.getByPlaceholderText("Search exercises"), "Custom retry");
  fireEvent.press(screen.getByRole("button", { name: "CREATE EXERCISE" }));
  fireEvent.press(screen.getByRole("button", { name: "SAVE & ADD EXERCISE" }));
  await waitFor(() => expect(Alert.alert).toHaveBeenCalled());
  const buttons = jest.mocked(Alert.alert).mock.calls[0][2]!;
  act(() => buttons.find((button) => button.text === "Retry")!.onPress!());
  await waitFor(() => expect(onAdd).toHaveBeenCalledTimes(1));
  expect(saveCustomExercise).toHaveBeenCalledTimes(2);
  expect(onAdd.mock.calls[0][0][0].name).toBe("Custom retry");
});

test("saved definitions identical to built-in options are not shown twice", async () => {
  saved = [{ id: "duplicate", name: "Bench Press", type: "strength", metricType: "weight_reps" }];
  render(sheet());
  await waitFor(() => expect(getCustomExercises).toHaveBeenCalled());
  fireEvent.changeText(screen.getByPlaceholderText("Search exercises"), "Bench Press");
  expect(screen.getAllByText("Bench Press")).toHaveLength(1);
});

test("fills the screen and closes the keyboard when the list is scrolled", () => {
  const view = render(sheet());
  expect(view.UNSAFE_getByType(BottomSheetModal).props.snapPoints).toEqual(["100%"]);
  expect(view.UNSAFE_getByType(SectionList).props.keyboardDismissMode).toBe("on-drag");
});

test("the search clear button empties the search and keeps the selection", () => {
  render(sheet());
  const search = screen.getByPlaceholderText("Search exercises");
  expect(screen.queryByRole("button", { name: "Clear search" })).toBeNull();
  fireEvent.changeText(search, "Decline Bench");
  fireEvent.press(screen.getByText("Decline Bench Press"));

  fireEvent.press(screen.getByRole("button", { name: "Clear search" }));
  expect(search.props.value).toBe("");
  // The full list is back, and the selection survived.
  expect(screen.getByText("Ab Wheel Rollout")).toBeTruthy();
  expect(screen.getByText("1 selected")).toBeTruthy();
});

test("adds a built-in recovery exercise as a single completion-only entry", () => {
  render(sheet());
  fireEvent.changeText(screen.getByPlaceholderText("Search exercises"), "Foam Rolling");
  expect(screen.getByText("RECOVERY")).toBeTruthy();
  fireEvent.press(screen.getByText("Foam Rolling"));
  fireEvent.press(screen.getByRole("button", { name: "ADD 1 EXERCISE" }));
  expect(onAdd).toHaveBeenCalledWith([
    expect.objectContaining({ exerciseId: "foam-rolling", metricType: "completion", sets: [{ id: expect.any(String) }] }),
  ]);
});

test.each([
  [false, ["STRENGTH", "CONDITIONING", "CARDIO", "RECOVERY"]],
  [true, ["RECOVERY", "STRENGTH", "CONDITIONING", "CARDIO"]],
])("orders the sections when recoveryFirst is %s", (recoveryFirst, titles) => {
  render(
    <QueryClientProvider client={client}>
      <AddExerciseSheet onClose={onClose} onAdd={onAdd} recoveryFirst={recoveryFirst} />
    </QueryClientProvider>,
  );
  const { sections } = screen.UNSAFE_getByType(SectionList).props;
  expect(sections.map((section: { title: string }) => section.title)).toEqual(titles);
});

test("saves a new exercise as recovery", async () => {
  render(sheet());
  fireEvent.changeText(screen.getByPlaceholderText("Search exercises"), "Massage gun");
  fireEvent.press(screen.getByRole("button", { name: "CREATE EXERCISE" }));
  fireEvent.press(screen.getByText("Recovery"));
  fireEvent.press(screen.getByText("Completion Only"));
  fireEvent.press(screen.getByRole("button", { name: "SAVE & ADD EXERCISE" }));
  await waitFor(() => expect(saveCustomExercise).toHaveBeenCalledWith(
    expect.objectContaining({ name: "Massage gun", type: "recovery", metricType: "completion" }),
  ));
});

test("creates a completion-only activity with a single entry", async () => {
  render(sheet());
  fireEvent.changeText(screen.getByPlaceholderText("Search exercises"), "HIIT Class");
  fireEvent.press(screen.getByRole("button", { name: "CREATE EXERCISE" }));
  fireEvent.press(screen.getByText("Completion Only"));
  fireEvent.press(screen.getByRole("button", { name: "SAVE & ADD EXERCISE" }));
  await waitFor(() => expect(onAdd).toHaveBeenCalledTimes(1));
  expect(onAdd.mock.calls[0][0]).toEqual([
    expect.objectContaining({ name: "HIIT Class", metricType: "completion", units: null, sets: [{ id: expect.any(String) }] }),
  ]);
});
