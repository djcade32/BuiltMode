import AddExerciseSheet from "@/components/workout/AddExerciseSheet";
import { fireEvent, render, screen } from "@testing-library/react-native";

jest.unmock("@/components/workout/AddExerciseSheet");
jest.unmock("@/components/ui/ThemedButton");

const onAdd = jest.fn();
const onClose = jest.fn();
const sheet = (visible = true) => <AddExerciseSheet visible={visible} onClose={() => onClose()} onAdd={(exercises) => onAdd(exercises)} />;
beforeEach(() => jest.clearAllMocks());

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

test("creates the named exercise and resets the sheet when reopened", () => {
  const view = render(sheet());
  fireEvent.changeText(screen.getByPlaceholderText("Search exercises"), "  Custom carry  ");
  fireEvent.press(screen.getByRole("button", { name: "CREATE EXERCISE" }));
  fireEvent.press(screen.getByText("Distance"));
  fireEvent.press(screen.getByRole("button", { name: "ADD EXERCISE" }));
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

test("adds a custom exercise together with the ones already selected", () => {
  render(sheet());
  const search = screen.getByPlaceholderText("Search exercises");
  fireEvent.changeText(search, "Decline Bench");
  fireEvent.press(screen.getByText("Decline Bench Press"));
  fireEvent.changeText(search, "Custom sled push");
  fireEvent.press(screen.getByRole("button", { name: "CREATE EXERCISE" }));
  fireEvent.press(screen.getByRole("button", { name: "ADD EXERCISE" }));
  expect(onAdd.mock.calls[0][0].map((exercise: { name: string }) => exercise.name)).toEqual([
    "Decline Bench Press",
    "Custom sled push",
  ]);
});
