import React from "react";
import { fireEvent, render } from "@testing-library/react-native";
import CreateSupersetSheet from "@/components/workout/CreateSupersetSheet";
import { makeExercise } from "../../test-utils/workout-fixtures";

const first = makeExercise({ id: "a", name: "Press", sets: [{ id: "a1" }, { id: "a2" }] });
const partner = makeExercise({ id: "b", name: "Row", sets: [{ id: "b1" }, { id: "b2" }] });

test("explains active-session eligibility when no partners are eligible", () => {
  const view = render(<CreateSupersetSheet members={[first]} exercises={[first]}
    emptyMessage="Only unstarted exercises without a duration timer can be paired."
    onClose={jest.fn()} onConfirm={jest.fn()} />);
  expect(view.getByText("Only unstarted exercises without a duration timer can be paired.")).toBeTruthy();
  expect(view.getByRole("button", { name: "CREATE SUPERSET" }).props.accessibilityState.disabled).toBe(true);
});

test("offers only existing ungrouped partners and waits for confirmation", () => {
  const create = jest.fn();
  const view = render(<CreateSupersetSheet members={[first]} exercises={[first, partner,
    makeExercise({ id: "c", name: "Grouped", supersetId: "group" })]} onClose={jest.fn()} onConfirm={create} />);
  expect(view.queryByRole("checkbox", { name: "Add Press to superset" })).toBeNull();
  expect(view.queryByRole("checkbox", { name: "Add Grouped to superset" })).toBeNull();
  expect(view.queryByText("ADD NEW EXERCISE")).toBeNull();
  fireEvent.press(view.getByRole("button", { name: "CREATE SUPERSET" }));
  expect(create).not.toHaveBeenCalled();
  fireEvent.press(view.getByRole("checkbox", { name: "Add Row to superset" }));
  expect(create).not.toHaveBeenCalled();
  fireEvent.press(view.getByRole("button", { name: "CREATE SUPERSET" }));
  expect(create).toHaveBeenCalledWith(["b"], false);
});

test.each([true, false])("explicitly offers blank sets to the shorter exercise: first shorter = %s", (firstShorter) => {
  const a = firstShorter ? { ...first, sets: first.sets.slice(0, 1) } : first;
  const b = firstShorter ? partner : { ...partner, sets: partner.sets.slice(0, 1) };
  const create = jest.fn();
  const view = render(<CreateSupersetSheet members={[a]} exercises={[a, b]} onClose={jest.fn()} onConfirm={create} />);
  fireEvent.press(view.getByRole("checkbox", { name: "Add Row to superset" }));
  expect(view.getByText(`Blank sets will be added to ${firstShorter ? "Press" : "Row"} to match 2 sets. Existing sets stay unchanged.`)).toBeTruthy();
  fireEvent.press(view.getByText("ADD 1 SET & CREATE SUPERSET"));
  expect(create).toHaveBeenCalledWith(["b"], true);
});

test("cancel and no eligible partners never create a pair", () => {
  const create = jest.fn();
  const close = jest.fn();
  const view = render(<CreateSupersetSheet members={[first]} exercises={[first]} onClose={close} onConfirm={create} />);
  expect(view.getByText(/Add another ungrouped exercise/)).toBeTruthy();
  fireEvent.press(view.getByRole("button", { name: "CLOSE" }));
  expect(close).toHaveBeenCalledTimes(1);
  expect(create).not.toHaveBeenCalled();
});

const squat = makeExercise({ id: "c", name: "Squat", sets: [{ id: "c1" }] });

test("returns several exercises in the order they were tapped", () => {
  const confirm = jest.fn();
  const view = render(<CreateSupersetSheet members={[first]} exercises={[first, partner, squat]} onClose={jest.fn()} onConfirm={confirm} />);
  const row = () => view.getByRole("checkbox", { name: "Add Row to superset" });
  fireEvent.press(row());
  fireEvent.press(view.getByRole("checkbox", { name: "Add Squat to superset" }));
  expect(view.getByText("Press → Row → Squat")).toBeTruthy();
  fireEvent.press(row());
  fireEvent.press(row());
  expect(view.getByText("Press → Squat → Row")).toBeTruthy();
  fireEvent.press(view.getByText("ADD 1 SET & CREATE SUPERSET"));
  expect(confirm).toHaveBeenCalledWith(["c", "b"], true);
});

test("adds to an existing superset", () => {
  const members = [first, partner].map((exercise) => ({ ...exercise, supersetId: "pair" }));
  const confirm = jest.fn();
  const view = render(<CreateSupersetSheet members={members} exercises={[...members, squat]} onClose={jest.fn()} onConfirm={confirm} />);
  expect(view.getByText("IN THIS SUPERSET")).toBeTruthy();
  expect(view.getAllByRole("checkbox")).toHaveLength(1);
  fireEvent.press(view.getByRole("checkbox", { name: "Add Squat to superset" }));
  expect(view.getByText("3")).toBeTruthy();
  fireEvent.press(view.getByText("ADD 1 SET & ADD TO SUPERSET"));
  expect(confirm).toHaveBeenCalledWith(["c"], true);
});
