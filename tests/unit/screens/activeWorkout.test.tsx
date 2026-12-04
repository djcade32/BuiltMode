import ActiveWorkout from "@/app/(protected)/activeWorkout";
import { useWorkoutStore } from "@/stores/workout-store";
import { useUserStore } from "@/stores/user-store";
import { fireEvent, render, waitFor } from "@testing-library/react-native";
import React from "react";
import { Alert } from "react-native";
import { KeyboardController } from "react-native-keyboard-controller";
import { resetWorkoutStore } from "../../test-utils/reset-workout-store";
import {
  makeActiveWorkoutDraft,
  makeCompleteWorkoutResponse,
} from "../../test-utils/workout-fixtures";

const mockReplace = jest.fn();
jest.mock("expo-router/react-navigation", () => ({ useIsFocused: () => true }));
const mockEndActivity = jest.fn();
let mockElapsedSeconds = 420;
jest.mock("@expo/vector-icons", () => ({
  MaterialIcons: "MaterialIcons", Entypo: "Entypo", FontAwesome6: "FontAwesome6",
  FontAwesome5: "FontAwesome5", Ionicons: "Ionicons", Feather: "Feather",
}));
// Exercise inputs are outside these progression tests; retain the real card and its completion button.
jest.mock("@/components/workout/exerciseSetItems/WeightAndRepsSetItem", () => () => null);
jest.mock("@/components/workout/exerciseSetItems/RepsOnlySetItem", () => () => null);
jest.mock("@/components/workout/exerciseSetItems/DurationSetItem", () => () => null);
jest.mock("@/components/workout/exerciseSetItems/DistanceSetItem", () => () => null);

jest.unmock("@/components/workout/AddExerciseSheet");
jest.unmock("@/components/workout/CurrentWorkoutCard");
jest.unmock("@/components/workout/NextExerciseItem");
jest.unmock("@/components/ui/ThemedButton");

jest.mock("expo-router", () => ({
  useRouter: () => ({
    replace: mockReplace,
  }),
}));

jest.mock("react-timer-hook", () => ({
  useStopwatch: () => ({
    pause: jest.fn(),
    start: jest.fn(),
    reset: jest.fn(),
    hours: 0,
    minutes: 7,
    seconds: mockElapsedSeconds % 60,
    isRunning: true,
    totalSeconds: mockElapsedSeconds,
  }),
}));

jest.mock("@/hooks/useWorkoutLiveActivity", () => ({
  useWorkoutLiveActivity: () => ({
    endWorkoutLiveActivity: mockEndActivity,
  }),
}));

describe("activeWorkout", () => {
  it("provides a keyboard dismiss button without changing workout data", () => {
    const draft = useWorkoutStore.getState().activeWorkoutDraft;
    const view = render(<ActiveWorkout />);
    fireEvent.press(view.getByRole("button", { name: "Dismiss keyboard" }));
    expect(KeyboardController.dismiss).toHaveBeenCalledTimes(1);
    expect(useWorkoutStore.getState().activeWorkoutDraft).toEqual(draft);
  });
  beforeEach(() => {
    resetWorkoutStore();
    jest.clearAllMocks();
    mockEndActivity.mockResolvedValue(undefined);
    mockElapsedSeconds = 420;
    useUserStore.setState({ user: { uid: "user-1" } as any });

    useWorkoutStore.setState({
      activeWorkoutDraft: makeActiveWorkoutDraft() as any,
      workoutProgress: {
        "exercise-1": { sets: [{ id: "set-1" } as any], completed: false },
        "exercise-2": { sets: [{ id: "set-2" } as any], completed: false },
      },
      isWorkoutComplete: false,
      currentExerciseIndex: 0,
    });
  });

  it.each([0, 1, 2])("creates a custom exercise with %i existing exercises while the timer updates", (count) => {
    const draft = makeActiveWorkoutDraft();
    const existing = draft.exercises.slice(0, count).map((exercise) => ({
      ...exercise,
      units: exercise.metricType === "weight_reps" ? "lbs" as const : null,
    }));
    useWorkoutStore.setState({ activeWorkoutDraft: { ...draft, exercises: existing } as any, workoutProgress: {} });
    const view = render(<ActiveWorkout />);
    fireEvent.press(view.getByText(count ? "EXERCISE" : "Add Exercise"));
    fireEvent.changeText(view.getByPlaceholderText("Search exercises"), "Custom cable press");
    const createButton = view.getByRole("button", { name: "CREATE EXERCISE" });
    for (let tick = 0; tick < 3; tick += 1) {
      mockElapsedSeconds += 1;
      view.rerender(<ActiveWorkout />);
    }
    expect(view.getByRole("button", { name: "CREATE EXERCISE" }) === createButton).toBe(true);
    fireEvent.press(createButton);
    expect(view.getByText("NEW EXERCISE")).toBeTruthy();
    fireEvent.press(view.getByRole("button", { name: "ADD EXERCISE" }));
    const state = useWorkoutStore.getState();
    expect(state.activeWorkoutDraft?.exercises).toHaveLength(count + 1);
    expect(state.activeWorkoutDraft?.exercises.slice(0, count)).toEqual(existing);
    expect(state.activeWorkoutDraft?.exercises[count]).toEqual(expect.objectContaining({ name: "Custom cable press", metricType: "weight_reps", units: "lbs" }));
    expect(state.currentExerciseIndex).toBe(count);
    expect(view.queryByText("NEW EXERCISE")).toBeNull();
  });

  it("renders current exercise", () => {
    const { getAllByText } = render(<ActiveWorkout />);
    expect(getAllByText("Bench Press").length).toBeGreaterThan(0);
  });

  it("alternates the real current card and marks the partner as NEXT", () => {
    const draft = makeActiveWorkoutDraft();
    draft.exercises = draft.exercises.map((exercise, index) => ({
      ...exercise, supersetId: "pair", sets: [{ id: `${index}-1` }, { id: `${index}-2` }],
    }));
    useWorkoutStore.setState({ activeWorkoutDraft: draft, workoutProgress: {} });
    const view = render(<ActiveWorkout />);
    expect(view.getByText("Set 1 of 2")).toBeTruthy();
    expect(view.getByText("NEXT")).toBeTruthy();
    fireEvent.press(view.getByText("COMPLETE SET"));
    expect(useWorkoutStore.getState().currentExerciseIndex).toBe(1);
    expect(view.getByText("Round 1 of 2")).toBeTruthy();
    expect(view.getByText("NEXT")).toBeTruthy();
    fireEvent.press(view.getByText("COMPLETE ROUND"));
    expect(useWorkoutStore.getState().currentExerciseIndex).toBe(0);
    expect(view.getByText("Set 2 of 2")).toBeTruthy();
  });

  it("advances current exercise when current exercise is completed", () => {
    useWorkoutStore.setState({ workoutProgress: {} });
    const { getByText } = render(<ActiveWorkout />);
    fireEvent.press(getByText("FINISH EXERCISE"));

    expect(useWorkoutStore.getState().currentExerciseIndex).toBe(1);
  });

  it("disables COMPLETE WORKOUT button until workout is complete", () => {
    const { getByTestId } = render(<ActiveWorkout />);
    const button = getByTestId("complete-workout-button");
    expect(button.props.accessibilityState.disabled).toBe(true);
  });

  it("enables COMPLETE WORKOUT button when workout is complete", () => {
    useWorkoutStore.setState({ isWorkoutComplete: true });

    const { getByTestId } = render(<ActiveWorkout />);
    const button = getByTestId("complete-workout-button");
    expect(button.props.accessibilityState.disabled).toBe(false);
  });

  it("logs workout and navigates to complete screen", async () => {
    const logWorkoutSpy = jest
      .spyOn(useWorkoutStore.getState(), "logWorkout")
      .mockResolvedValue(makeCompleteWorkoutResponse() as any);

    useWorkoutStore.setState({ isWorkoutComplete: true });

    const { getByText } = render(<ActiveWorkout />);
    fireEvent.press(getByText("COMPLETE WORKOUT"));

    await waitFor(() => {
      expect(logWorkoutSpy).toHaveBeenCalledWith(420);
      expect(mockReplace).toHaveBeenCalledWith("/(protected)/workoutComplete");
    });
  });

  it("shows exit confirmation when exit is selected", () => {
    const alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    const { getByText } = render(<ActiveWorkout />);

    fireEvent.press(getByText("Exit"));

    expect(alertSpy).toHaveBeenCalledWith(
      "Are You Sure?",
      "All workout progress will be lost.",
      expect.any(Array),
    );
  });

  it("clears workout when exit is confirmed", () => {
    const clearWorkoutSpy = jest.spyOn(useWorkoutStore.getState(), "clearWorkout");

    jest.spyOn(Alert, "alert").mockImplementation((title, message, buttons) => {
      const destructive = buttons?.find((b: any) => b.text === "Continue");
      destructive?.onPress?.();
    });

    const { getByText } = render(<ActiveWorkout />);
    fireEvent.press(getByText("Exit"));

    return waitFor(() => {
      expect(clearWorkoutSpy).toHaveBeenCalled();
    });
  });

  it("navigates after saving even when live activity cleanup fails", async () => {
    jest.spyOn(useWorkoutStore.getState(), "logWorkout").mockResolvedValue(makeCompleteWorkoutResponse() as any);
    mockEndActivity.mockRejectedValue(new Error("LiveActivityNotFoundException"));
    useWorkoutStore.setState({ isWorkoutComplete: true });
    const view = render(<ActiveWorkout />);
    fireEvent.press(view.getByText("COMPLETE WORKOUT"));
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith("/(protected)/workoutComplete"));
  });
  it("shows a save error and preserves the workout for retry", async () => {
    jest.spyOn(useWorkoutStore.getState(), "logWorkout").mockRejectedValue(new Error("Invalid field: exercises.0.units"));
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    useWorkoutStore.setState({ isWorkoutComplete: true });
    const view = render(<ActiveWorkout />);
    fireEvent.press(view.getByText("COMPLETE WORKOUT"));
    await waitFor(() => expect(alert).toHaveBeenCalledWith("Unable to complete workout", "Invalid field: exercises.0.units"));
    expect(mockReplace).not.toHaveBeenCalled();
    expect(mockEndActivity).not.toHaveBeenCalled();
    expect(useWorkoutStore.getState().activeWorkoutDraft).not.toBeNull();
  });
});
