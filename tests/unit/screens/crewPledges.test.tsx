import MakePledgeScreen from "@/app/(protected)/(tabs)/(feed)/crews/[id]/make-pledge";
import CrewPledgesScreen from "@/app/(protected)/(tabs)/(feed)/crews/[id]/pledges";
import { endPledge, makePledge } from "@/services/crew-service";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import React from "react";
import { Alert } from "react-native";

const mockUseQuery = jest.fn();
const mockPush = jest.fn();
let mockOnAdd: (exercises: object[]) => void;

jest.mock("expo-router", () => ({
  useRouter: () => ({ back: jest.fn(), push: mockPush }),
  useLocalSearchParams: () => ({ id: "iron-crew" }),
}));
jest.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ invalidateQueries: jest.fn() }),
  useMutation: ({ mutationFn }: { mutationFn: () => void }) => ({ mutate: () => mutationFn(), isPending: false }),
}));
jest.mock("@/hooks/useQuery", () => ({ useQuery: (...args: unknown[]) => mockUseQuery(...args) }));
jest.mock("@/hooks/crews/useMyCrews", () => ({ crewQueryKeys: { details: (id: string) => ["crew-details", id] } }));
jest.mock("@/services/crew-service", () => ({
  getCrewDetails: jest.fn(), makePledge: jest.fn(), endPledge: jest.fn(),
  getCrewErrorMessage: (_error: unknown, fallback: string) => fallback,
}));
jest.mock("@/stores/user-store", () => ({
  useUserStore: (selector: (state: unknown) => unknown) =>
    selector({ user: { uid: "norman", weeklyTargetDays: 4, pendingWeeklyTargetDays: null, homeTimezone: "America/New_York" } }),
}));
jest.mock("@/components/ui/Avatar", () => () => null);
jest.mock("@/components/workout/AddExerciseSheet", () => ({ onAdd }: { onAdd: typeof mockOnAdd }) => {
  mockOnAdd = onAdd;
  return null;
});

const squat = { exerciseId: "back-squat", name: "Back Squat", metricType: "weight_reps" };
const run = { exerciseId: "running", name: "Running", metricType: "distance" };
const pledge = (uid: string, change: object = {}) => ({
  pledgeId: uid, uid, exercises: [squat], minimum: null, timesPerWeek: 2, weeks: 4, startWeekId: "2026-12-21",
  weekNumber: 2, daysThisWeek: 1, weeksCounted: 1, weeksKept: 1, isFinished: false, ...change,
});
const showPledges = (pledges: object[]) => {
  mockUseQuery.mockReturnValue({
    data: { name: "The Iron Crew", members: [{ uid: "norman", displayName: "Norman" }, { uid: "dante", displayName: "Dante" }], pledges },
    isLoading: false, error: null, refetch: jest.fn(),
  });
  render(<CrewPledgesScreen />);
};
const addExercises = (exercises: object[]) => {
  fireEvent.press(screen.getByText("+ Add exercise"));
  act(() => mockOnAdd(exercises));
};

beforeEach(() => jest.clearAllMocks());

test("lists the crew's pledges and finished ones, and offers to make one", () => {
  showPledges([pledge("dante"), pledge("norman", { isFinished: true, weeksCounted: 4, weeksKept: 3 })]);
  expect(screen.getByText("Dante")).toBeTruthy();
  expect(screen.getByText("FINISHED")).toBeTruthy();
  expect(screen.getByText("3 of 4 weeks kept")).toBeTruthy();
  fireEvent.press(screen.getByText("MAKE A PLEDGE"));
  expect(mockPush).toHaveBeenCalledWith("/(protected)/(tabs)/(feed)/crews/iron-crew/make-pledge");
});

test("ending a pledge asks first", () => {
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  showPledges([pledge("norman")]);
  expect(screen.queryByText("MAKE A PLEDGE")).toBeNull();
  fireEvent.press(screen.getByText("End early"));
  expect(endPledge).not.toHaveBeenCalled();
  alert.mock.calls[0][2]?.[1].onPress?.();
  expect(endPledge).toHaveBeenCalledWith({ crewId: "iron-crew" });
});

test("a pledge that hasn't started can be cancelled", () => {
  showPledges([pledge("norman", { weekNumber: 0 })]);
  expect(screen.getByText("Cancel pledge")).toBeTruthy();
});

test("makes a pledge with a minimum, up to the weekly target", () => {
  render(<MakePledgeScreen />);
  expect(screen.getByRole("button", { name: "MAKE PLEDGE", disabled: true })).toBeTruthy();

  addExercises([run, run]);
  fireEvent.changeText(screen.getByLabelText("Minimum amount"), "1,5");
  fireEvent.press(screen.getByLabelText("km"));
  expect(screen.queryByLabelText("5")).toBeNull();
  fireEvent.press(screen.getByLabelText("3"));
  fireEvent.press(screen.getByLabelText("6 wks"));
  fireEvent.press(screen.getByText("MAKE PLEDGE"));
  expect(makePledge).toHaveBeenCalledWith({
    crewId: "iron-crew", exercises: [run], minimum: { amount: 1.5, unit: "km" }, timesPerWeek: 3, weeks: 6,
  });
});

test("drops the minimum when the exercises are logged in different ways", () => {
  render(<MakePledgeScreen />);
  addExercises([run]);
  fireEvent.changeText(screen.getByLabelText("Minimum amount"), "0");
  expect(screen.getByText("Enter a number above 0.")).toBeTruthy();
  addExercises([squat]);
  expect(screen.queryByLabelText("Minimum amount")).toBeNull();
  fireEvent.press(screen.getByText("MAKE PLEDGE"));
  expect(makePledge).toHaveBeenCalledWith(expect.objectContaining({ exercises: [run, squat], minimum: null }));
});

test("leaves out an unsaved exercise and stops at five", () => {
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  render(<MakePledgeScreen />);
  addExercises([{ name: "Mystery", metricType: "reps_only" }]);
  expect(alert).toHaveBeenCalledWith("Save this exercise first", expect.any(String));
  addExercises(Array.from({ length: 6 }, (_, index) => ({ ...squat, exerciseId: `e-${index}`, name: `Squat ${index}` })));
  expect(alert).toHaveBeenCalledWith("Too many exercises", expect.any(String));
  expect(screen.queryByLabelText("Remove Squat 5")).toBeNull();
  expect(screen.queryByText("+ Add exercise")).toBeNull();
});
