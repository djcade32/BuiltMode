import PickCrewWorkoutScreen from "@/app/(protected)/(tabs)/(feed)/crews/[id]/pick-workout";
import CrewWorkoutScreen from "@/app/(protected)/(tabs)/(feed)/crews/[id]/workout";
import { getExerciseTarget } from "@/lib/crews/crewWorkout";
import { useWorkoutStore } from "@/stores/workout-store";
import { fireEvent, render, screen } from "@testing-library/react-native";
import React from "react";
import { Alert } from "react-native";
import { resetWorkoutStore } from "../../test-utils/reset-workout-store";
import { makeExercise } from "../../test-utils/workout-fixtures";

const mockUseQuery = jest.fn();
const mockPush = jest.fn();
const mockMutate = jest.fn();
let mockViewer = "norman";
let mockTemplates: object[] = [];

jest.mock("expo-router", () => ({
  useRouter: () => ({ back: jest.fn(), push: mockPush }),
  useLocalSearchParams: () => ({ id: "iron-crew" }),
}));
jest.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ invalidateQueries: jest.fn() }),
  useMutation: () => ({ mutate: mockMutate, isPending: false }),
}));
jest.mock("@/hooks/useQuery", () => ({ useQuery: (...args: unknown[]) => mockUseQuery(...args) }));
jest.mock("@/hooks/crews/useMyCrews", () => ({ crewQueryKeys: { details: (id: string) => ["crew-details", id] } }));
jest.mock("@/hooks/workouts/useUserTemplatesInfinite", () => ({
  useUserTemplatesInfinite: () => ({ data: { pages: [{ items: mockTemplates }] }, isLoading: false, error: null }),
}));
jest.mock("@/services/crew-service", () => ({
  getCrewDetails: jest.fn(),
  setCrewWorkout: jest.fn(),
  getCrewErrorMessage: (_error: unknown, fallback: string) => fallback,
}));
jest.mock("@/stores/user-store", () => ({
  useUserStore: (selector: (state: unknown) => unknown) => selector({ user: { uid: mockViewer } }),
}));
jest.mock("@/components/ui/Avatar", () => () => null);

const exercises = [makeExercise({ id: "a", name: "Push-Ups", metricType: "reps_only", units: null, sets: [{ id: "1", reps: 20 }, { id: "2", reps: 20 }] })];
const showWorkout = (viewer: string, change: object = {}) => {
  mockViewer = viewer;
  mockUseQuery.mockReturnValue({
    data: {
      name: "The Iron Crew", ownerUid: "norman",
      members: [{ uid: "norman", displayName: "Norman" }, { uid: "dante", displayName: "Dante" }],
      crewWorkout: {
        weekId: "2026-12-14", pickId: "pick-1", pickedByUid: "norman", name: "Iron Circuit", workoutType: "conditioning",
        exercises, completions: [], isLocked: false, ...change,
      },
    },
    isLoading: false, error: null, refetch: jest.fn(),
  });
  render(<CrewWorkoutScreen />);
};

beforeEach(() => {
  resetWorkoutStore();
  jest.clearAllMocks();
});

test("starting opens the workout in Build Workout with the crew tag", () => {
  showWorkout("dante");
  expect(screen.getByText("2 × 20 reps")).toBeTruthy();
  expect(screen.queryByLabelText("Change workout")).toBeNull();
  fireEvent.press(screen.getByText("START WORKOUT"));
  expect(useWorkoutStore.getState().initialWorkout).toMatchObject({
    name: "Iron Circuit", crewWorkout: { crewId: "iron-crew", weekId: "2026-12-14", pickId: "pick-1" },
  });
  expect(mockPush).toHaveBeenCalledWith("/(protected)/(tabs)/(workout)/buildWorkout", { withAnchor: true });
});

test("shows who finished and opens their workout", () => {
  showWorkout("dante", {
    completions: [{ uid: "dante", sessionId: "s1", completedAtMs: new Date(2026, 11, 16, 12).getTime() }], isLocked: true,
  });
  expect(screen.getByText("1 OF 2")).toBeTruthy();
  expect(screen.getByText("Not yet")).toBeTruthy();
  expect(screen.queryByText("START WORKOUT")).toBeNull();
  fireEvent.press(screen.getByLabelText("View workout, You, finished Wednesday"));
  expect(mockPush).toHaveBeenCalledWith("/(protected)/(workoutHistoryDetails)/s1");
});

test("the owner can change it only until someone finishes", () => {
  showWorkout("norman");
  fireEvent.press(screen.getByLabelText("Change workout"));
  expect(mockPush).toHaveBeenCalledWith("/(protected)/(tabs)/(feed)/crews/iron-crew/pick-workout");
  screen.unmount();
  showWorkout("norman", { isLocked: true });
  expect(screen.queryByLabelText("Change workout")).toBeNull();
});

test("picking a template asks first", () => {
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  mockTemplates = [{ id: "t1", name: "Leg Day", exercises }];
  render(<PickCrewWorkoutScreen />);
  fireEvent.press(screen.getByLabelText("Pick Leg Day"));
  expect(mockMutate).not.toHaveBeenCalled();
  alert.mock.calls[0][2]?.[1].onPress?.();
  expect(mockMutate).toHaveBeenCalledWith("t1");
});

test("explains what to do without any templates", () => {
  mockTemplates = [];
  render(<PickCrewWorkoutScreen />);
  expect(screen.getByText(/You don't have any templates yet/)).toBeTruthy();
});

test("describes each exercise's target", () => {
  const run = makeExercise({ metricType: "distance", units: "m", sets: [{ id: "1", distanceMiles: 400 }] });
  expect(getExerciseTarget(run)).toBe("1 × 400 m");
  expect(getExerciseTarget({ ...run, sets: [...run.sets, { id: "2", distanceMiles: 800 }] })).toBe("2 sets");
  expect(getExerciseTarget({ ...run, sets: [{ id: "1" }] })).toBe("1 set");
  expect(getExerciseTarget({ ...exercises[0], repRange: { min: 8, max: 12 } })).toBe("2 × 8–12 reps");
});
