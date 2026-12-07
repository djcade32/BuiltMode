import React from "react";
import { fireEvent, render } from "@testing-library/react-native";
import CreateSupersetSheet from "@/components/workout/CreateSupersetSheet";
import { makeExercise } from "../../test-utils/workout-fixtures";

const first = makeExercise({ id: "a", name: "Press", sets: [{ id: "a1" }, { id: "a2" }] });
const partner = makeExercise({ id: "b", name: "Row", sets: [{ id: "b1" }, { id: "b2" }] });

test("explains active-session eligibility when no partners are eligible", () => {
  const view = render(<CreateSupersetSheet firstExercise={first} exercises={[first]}
    emptyMessage="Only unstarted exercises without a duration timer can be paired."
    onClose={jest.fn()} onCreate={jest.fn()} />);
  expect(view.getByText("Only unstarted exercises without a duration timer can be paired.")).toBeTruthy();
  expect(view.getByRole("button", { name: "CREATE SUPERSET" }).props.accessibilityState.disabled).toBe(true);
});

test("offers only existing ungrouped partners and waits for confirmation", () => {
  const create = jest.fn();
  const view = render(<CreateSupersetSheet firstExercise={first} exercises={[first, partner,
    makeExercise({ id: "c", name: "Grouped", supersetId: "group" })]} onClose={jest.fn()} onCreate={create} />);
  expect(view.queryByRole("radio", { name: "Pair with Press" })).toBeNull();
  expect(view.queryByRole("radio", { name: "Pair with Grouped" })).toBeNull();
  expect(view.queryByText("ADD NEW EXERCISE")).toBeNull();
  fireEvent.press(view.getByRole("button", { name: "CREATE SUPERSET" }));
  expect(create).not.toHaveBeenCalled();
  fireEvent.press(view.getByRole("radio", { name: "Pair with Row" }));
  expect(create).not.toHaveBeenCalled();
  fireEvent.press(view.getByRole("button", { name: "CREATE SUPERSET" }));
  expect(create).toHaveBeenCalledWith("b", false);
});

test.each([true, false])("explicitly offers blank sets to the shorter exercise: first shorter = %s", (firstShorter) => {
  const a = firstShorter ? { ...first, sets: first.sets.slice(0, 1) } : first;
  const b = firstShorter ? partner : { ...partner, sets: partner.sets.slice(0, 1) };
  const create = jest.fn();
  const view = render(<CreateSupersetSheet firstExercise={a} exercises={[a, b]} onClose={jest.fn()} onCreate={create} />);
  fireEvent.press(view.getByRole("radio", { name: "Pair with Row" }));
  expect(view.getByText(`Add 1 blank set to ${firstShorter ? "Press" : "Row"} to match. Existing sets stay unchanged.`)).toBeTruthy();
  fireEvent.press(view.getByText("ADD 1 SET & CREATE SUPERSET"));
  expect(create).toHaveBeenCalledWith("b", true);
});

test("cancel and no eligible partners never create a pair", () => {
  const create = jest.fn();
  const close = jest.fn();
  const view = render(<CreateSupersetSheet firstExercise={first} exercises={[first]} onClose={close} onCreate={create} />);
  expect(view.getByText(/Add another ungrouped exercise/)).toBeTruthy();
  fireEvent.press(view.getByRole("button", { name: "CLOSE" }));
  expect(close).toHaveBeenCalledTimes(1);
  expect(create).not.toHaveBeenCalled();
});
