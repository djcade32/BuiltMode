import RemoveRecordSheet from "@/components/exercises/RemoveRecordSheet";
import { fireEvent, render, screen } from "@testing-library/react-native";
import React from "react";

const mockPreview = jest.fn();
jest.mock("@/hooks/workouts/useExerciseStats", () => ({
  useRecordRemovalPreview: (_uid: string, _exerciseId: string, set: unknown) => mockPreview(set),
}));

const KG_PER_LB = 0.45359237;
const record = (sessionId: string, id: string, weight: number, reps: number) => ({
  score: weight * KG_PER_LB, set: { id, weight, reps }, units: "lbs", sessionId,
  achievedAt: { seconds: new Date("2026-12-09T18:00:00Z").getTime() / 1000, nanoseconds: 0 },
});
const typo = record("s2", "typo", 2250, 5);
const stats = { exerciseId: "bench-press", records: { bestSet: typo, maxWeight: typo } } as any;
const onConfirm = jest.fn();
const renderSheet = () =>
  render(<RemoveRecordSheet uid="u1" stats={stats} isSaving={false} onConfirm={onConfirm} onClose={jest.fn()} />);

const removeButton = () => screen.getByRole("button", { name: "Remove PR" });

beforeEach(() => {
  jest.clearAllMocks();
  mockPreview.mockImplementation((set) => ({
    data: set ? { records: { maxWeight: record("s3", "c", 225, 5) } } : undefined, isFetching: false,
  }));
});

test("lists a set once with every PR it holds, and shows what replaces it before removing", () => {
  renderSheet();
  expect(removeButton()).toBeDisabled();

  fireEvent.press(screen.getByLabelText("Best Set + Max Weight: 2250 lbs × 5"));
  expect(screen.getByText("Max Weight: 225 lbs")).toBeTruthy();
  expect(screen.getByText("Best Set: None yet")).toBeTruthy();

  fireEvent.press(screen.getByText("Remove PR"));
  expect(onConfirm).toHaveBeenCalledWith(expect.objectContaining({ sessionId: "s2", setId: "typo" }));
});

test("can't remove until the replacement has loaded, and offers a retry when it fails", () => {
  const refetch = jest.fn();
  mockPreview.mockReturnValue({ data: undefined, isFetching: false, refetch });
  renderSheet();
  fireEvent.press(screen.getByLabelText("Best Set + Max Weight: 2250 lbs × 5"));
  expect(removeButton()).toBeDisabled();

  fireEvent.press(screen.getByText(/Couldn’t load your next best set/));
  expect(refetch).toHaveBeenCalled();
});
