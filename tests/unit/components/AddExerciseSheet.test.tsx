import AddExerciseSheet from "@/components/workout/AddExerciseSheet";
import { fireEvent, render, screen } from "@testing-library/react-native";

jest.unmock("@/components/workout/AddExerciseSheet");
jest.unmock("@/components/ui/ThemedButton");

const onSelect = jest.fn();
const onClose = jest.fn();
const sheet = (visible = true) => <AddExerciseSheet visible={visible} onClose={() => onClose()} onSelect={(exercise) => onSelect(exercise)} />;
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
  expect(onSelect).not.toHaveBeenCalled();
});

test("creates the named exercise and resets the sheet when reopened", () => {
  const view = render(sheet());
  fireEvent.changeText(screen.getByPlaceholderText("Search exercises"), "  Custom carry  ");
  fireEvent.press(screen.getByRole("button", { name: "CREATE EXERCISE" }));
  fireEvent.press(screen.getByText("Distance"));
  fireEvent.press(screen.getByRole("button", { name: "ADD EXERCISE" }));
  expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ name: "Custom carry", metricType: "distance", units: "mi", sets: expect.any(Array) }));
  expect(onSelect.mock.calls[0][0].sets).toHaveLength(3);
  expect(onClose).toHaveBeenCalledTimes(1);
  view.rerender(sheet(false));
  view.rerender(sheet());
  expect(screen.queryByText("NEW EXERCISE")).toBeNull();
  expect(screen.getByPlaceholderText("Search exercises").props.value).toBe("");
});
