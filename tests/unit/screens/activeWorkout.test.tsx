jest.mock("@/hooks/workouts/useCustomExercises", () => ({
  useCustomExercises: () => ({ exercises: [], isLoading: false, error: null, refetch: jest.fn(), save: jest.fn().mockResolvedValue({}) }),
}));
let mockLastWorkouts: Record<string, any[]> = {};
const mockUseLastWorkouts = jest.fn((_uid: string, _exerciseIds: string[]) => mockLastWorkouts);
jest.mock("@/hooks/workouts/useExerciseStats", () => ({
  useLastWorkouts: (uid: string, exerciseIds: string[]) => mockUseLastWorkouts(uid, exerciseIds),
}));
import ActiveWorkout from "@/app/(protected)/activeWorkout";
import AddExerciseSheet from "@/components/workout/AddExerciseSheet";
import { useWorkoutStore } from "@/stores/workout-store";
import { useUserStore } from "@/stores/user-store";
import { act, fireEvent, render, waitFor } from "@testing-library/react-native";
import { v4 as uuidv4 } from "uuid";
import React from "react";
import { Alert, AppState } from "react-native";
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
  MaterialIcons: "MaterialIcons", MaterialCommunityIcons: "MaterialCommunityIcons", Entypo: "Entypo", FontAwesome6: "FontAwesome6",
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
  useStopwatch: () => {
    const [isRunning, setIsRunning] = jest.requireActual("react").useState(true);
    return {
      pause: () => setIsRunning(false),
      start: () => setIsRunning(true),
      reset: jest.fn(),
      hours: 0,
      minutes: 7,
      seconds: mockElapsedSeconds % 60,
      isRunning,
      totalSeconds: mockElapsedSeconds,
    };
  },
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
    let nextId = 0;
    jest.mocked(uuidv4).mockImplementation(() => `active-${nextId++}` as any);
    mockEndActivity.mockResolvedValue(undefined);
    mockElapsedSeconds = 420;
    mockLastWorkouts = {};
    useUserStore.setState({ user: { uid: "user-1" } as any });

    useWorkoutStore.setState({
      activeWorkoutDraft: makeActiveWorkoutDraft() as any,
      workoutProgress: {
        "exercise-1": { sets: [{ id: "set-1" } as any], completed: false },
        "exercise-2": { sets: [{ id: "set-2" } as any], completed: false },
      },
      isWorkoutComplete: false,
      currentExerciseIndex: 0,
      durationSetTimer: null,
    });
  });

  const setupPair = (grouped: boolean) => {
    const draft = makeActiveWorkoutDraft();
    draft.exercises = draft.exercises.map((exercise, index) => ({ ...exercise,
      ...(grouped ? { supersetId: "pair" } : {}), sets: [{ id: `${index}-1` }, { id: `${index}-2` }],
    }));
    useWorkoutStore.setState({ activeWorkoutDraft: draft, workoutProgress: {} });
  };

  describe("last time's numbers", () => {
    const benchWorkout = (sets: object[], metricType = "weight_reps") => ({
      sessionId: "past",
      workoutLocalDate: "2025-12-19",
      completedAt: { seconds: 0, nanoseconds: 0 },
      exercises: [{ id: "past-bench", name: "Bench Press", metricType, sets }],
    });
    const currentSets = () => useWorkoutStore.getState().activeWorkoutDraft!.exercises[0].sets;

    it("loads every exercise when the workout opens", () => {
      setupPair(false);
      render(<ActiveWorkout />);
      expect(mockUseLastWorkouts).toHaveBeenCalledWith("user-1", ["bench-press", "pull-ups"]);
    });

    it("shows a previous result on every set and fills in only the one tapped", () => {
      setupPair(false);
      mockLastWorkouts = {
        "bench-press": [benchWorkout([{ id: "p1", weight: 185, reps: 8 }, { id: "p2", weight: 185, reps: 7 }])],
      };
      const view = render(<ActiveWorkout />);
      ["SET", "PREVIOUS", "LBS", "REPS"].forEach((heading) => expect(view.getByText(heading)).toBeTruthy());
      expect(currentSets()).toEqual([{ id: "0-1" }, { id: "0-2" }]);

      fireEvent.press(view.getByText("185 × 7"));
      expect(currentSets()).toEqual([{ id: "0-1" }, { id: "0-2", weight: 185, reps: 7 }]);

      // Once filled in, there is nothing left to use.
      expect(view.queryByRole("button", { name: /185 lbs × 7/ })).toBeNull();
      expect(view.getByRole("button", { name: /185 lbs × 8/ })).toBeTruthy();
    });

    it("can't change a set after it is completed", () => {
      setupPair(false);
      mockLastWorkouts = { "bench-press": [benchWorkout([{ id: "p1", weight: 185, reps: 8 }])] };
      const view = render(<ActiveWorkout />);
      fireEvent.press(view.getByText("COMPLETE SET"));
      expect(view.getByText("185 × 8")).toBeTruthy();
      expect(view.queryByRole("button", { name: /185 lbs × 8/ })).toBeNull();
    });

    it("can't change a set's time while its timer is on", () => {
      setupPair(false);
      const draft = useWorkoutStore.getState().activeWorkoutDraft!;
      const plank = { ...draft.exercises[0], metricType: "duration" as const, sets: [{ id: "0-1", durationSec: 30 }] };
      useWorkoutStore.setState({
        activeWorkoutDraft: { ...draft, exercises: [plank, draft.exercises[1]] },
        durationSetTimer: { exerciseId: "exercise-1", setId: "0-1", status: "running", startedAtMs: 1,
          expiresAtMs: Date.now() + 30000, durationSeconds: 30, pausedRemainingSeconds: null },
      });
      mockLastWorkouts = { "bench-press": [benchWorkout([{ id: "p1", durationSec: 90 }], "duration")] };
      const view = render(<ActiveWorkout />);
      expect(view.getByText("01:30")).toBeTruthy();
      expect(view.queryByRole("button", { name: /01:30/ })).toBeNull();
    });

    it("shows a dash on every set when nothing has loaded", () => {
      setupPair(false);
      const view = render(<ActiveWorkout />);
      expect(view.getAllByText("—")).toHaveLength(2);
      expect(view.getByText("COMPLETE SET")).toBeTruthy();
    });
  });

  it("starts manually, replaces with configured rest, and adjusts only the countdown", () => {
    setupPair(false);
    const draft = useWorkoutStore.getState().activeWorkoutDraft!;
    useWorkoutStore.setState({ activeWorkoutDraft: { ...draft,
      exercises: draft.exercises.map((exercise, index) => index === 0 ? { ...exercise, restSeconds: 90 } : exercise) } });
    const view = render(<ActiveWorkout />);
    fireEvent.press(view.getByLabelText("Start workout timer"));
    fireEvent.press(view.getByLabelText("Set rest to 5:00"));
    fireEvent.press(view.getByText("START TIMER"));
    expect(useWorkoutStore.getState().workoutTimer?.kind).toBe("manual");
    fireEvent.press(view.getByText("COMPLETE SET"));
    expect(useWorkoutStore.getState().workoutTimer?.kind).toBe("rest");
    const deadline = useWorkoutStore.getState().workoutTimer!.endsAtMs!;
    fireEvent.press(view.getByLabelText("Expand workout timer"));
    fireEvent.press(view.getByLabelText("Add 15 seconds"));
    expect(useWorkoutStore.getState().workoutTimer!.endsAtMs).toBe(deadline + 15000);
    expect(useWorkoutStore.getState().activeWorkoutDraft!.exercises[0].restSeconds).toBe(90);
    fireEvent.press(view.getByLabelText("Stop timer"));
    expect(view.getByLabelText("Start workout timer")).toBeTruthy();
  });

  describe("pausing during a run", () => {
    const isRunGoing = () => useWorkoutStore.getState().activeRun?.startedAtMs != null;
    const openWorkoutWithRun = () => {
      useWorkoutStore.getState().startRun({ exerciseId: "exercise-1", setId: "set-1", usesGps: true });
      expect(isRunGoing()).toBe(true);
      return render(<ActiveWorkout />);
    };

    it("pauses and resumes the run with the workout", () => {
      const view = openWorkoutWithRun();
      fireEvent.press(view.getByText("Pause"));
      expect(view.getByText("Resume")).toBeTruthy();
      expect(isRunGoing()).toBe(false);

      fireEvent.press(view.getByText("Resume"));
      expect(view.getByText("Pause")).toBeTruthy();
      expect(isRunGoing()).toBe(true);
    });

    it("leaves a run paused when the user had paused it first", () => {
      const view = openWorkoutWithRun();
      act(() => useWorkoutStore.getState().pauseRun());
      fireEvent.press(view.getByText("Pause"));
      fireEvent.press(view.getByText("Resume"));
      expect(view.getByText("Pause")).toBeTruthy();
      expect(isRunGoing()).toBe(false);
    });

    it("keeps the workout going when only the run is paused", () => {
      const view = openWorkoutWithRun();
      act(() => useWorkoutStore.getState().pauseRun());
      expect(view.getByText("Pause")).toBeTruthy();
    });

    it("resumes the workout when its run resumes", () => {
      const view = openWorkoutWithRun();
      fireEvent.press(view.getByText("Pause"));
      act(() => useWorkoutStore.getState().resumeRun());
      expect(view.getByText("Pause")).toBeTruthy();
    });

    it("resumes the workout when a new run starts", () => {
      const view = render(<ActiveWorkout />);
      fireEvent.press(view.getByText("Pause"));
      expect(view.getByText("Resume")).toBeTruthy();
      act(() => useWorkoutStore.getState().startRun({ exerciseId: "exercise-1", setId: "set-1", usesGps: true }));
      expect(view.getByText("Pause")).toBeTruthy();
    });
  });

  describe("renaming the workout", () => {
    const openNameSheet = () => {
      useWorkoutStore.setState({ activeWorkoutDraft: { ...makeActiveWorkoutDraft(), name: "Push Day" } as any });
      const view = render(<ActiveWorkout />);
      fireEvent.press(view.getByText("Edit Name"));
      fireEvent.changeText(view.getByDisplayValue("Push Day"), "Upper Body");
      return view;
    };

    it("shows and stores the new name without changing progress", () => {
      const { workoutProgress } = useWorkoutStore.getState();
      const view = openNameSheet();
      fireEvent.press(view.getByText("SAVE NAME"));

      expect(view.getByText("Upper Body")).toBeTruthy();
      expect(view.queryByText("Push Day")).toBeNull();
      expect(useWorkoutStore.getState().activeWorkoutDraft?.name).toBe("Upper Body");
      expect(useWorkoutStore.getState().workoutProgress).toEqual(workoutProgress);
    });

    it("keeps the old name when cancelled", () => {
      const view = openNameSheet();
      fireEvent.press(view.getByText("CANCEL"));

      expect(useWorkoutStore.getState().activeWorkoutDraft?.name).toBe("Push Day");
    });
  });

  it.each([false, true])("persists rest without changing progress (superset: %s)", (grouped) => {
    setupPair(grouped);
    const before = useWorkoutStore.getState();
    const view = render(<ActiveWorkout />);
    fireEvent.press(view.getAllByText("Rest Timer")[0]);
    fireEvent.press(view.getByLabelText("Set rest to 1:30"));
    fireEvent.press(view.getByText("SAVE REST TIMER"));
    const after = useWorkoutStore.getState();
    const field = grouped ? "supersetRestSeconds" : "restSeconds";
    expect(after.activeWorkoutDraft!.exercises[0][field]).toBe(90);
    expect(after.activeWorkoutDraft!.exercises[1][field]).toBe(grouped ? 90 : undefined);
    expect(after.workoutProgress).toEqual(before.workoutProgress);
    expect(after.currentExerciseIndex).toBe(before.currentExerciseIndex);
    expect(after.durationSetTimer).toBe(before.durationSetTimer);
    expect(view.getAllByText(`Rest between ${grouped ? "rounds" : "sets"}: 1:30`).length).toBeGreaterThan(0);
  });

  it.each([false, true])("edits the rest timer by tapping it (superset: %s)", (grouped) => {
    setupPair(grouped);
    const field = grouped ? "supersetRestSeconds" : "restSeconds";
    const draft = useWorkoutStore.getState().activeWorkoutDraft!;
    useWorkoutStore.setState({ activeWorkoutDraft: { ...draft,
      exercises: draft.exercises.map((exercise) => ({ ...exercise, [field]: 90 })) } });
    const view = render(<ActiveWorkout />);

    fireEvent.press(view.getByRole("button", {
      name: `Rest between ${grouped ? "rounds" : "sets"}, 1:30. Edit rest timer`,
    }));
    fireEvent.press(view.getByLabelText("Set rest to 5:00"));
    fireEvent.press(view.getByText("SAVE REST TIMER"));

    const { exercises } = useWorkoutStore.getState().activeWorkoutDraft!;
    expect(exercises[0][field]).toBe(300);
    expect(exercises[1][field]).toBe(grouped ? 300 : 90);
  });

  it("pairs unstarted exercises and shows round progress after both sets complete", () => {
    setupPair(false);
    const view = render(<ActiveWorkout />);
    fireEvent.press(view.getAllByText("Create Superset")[0]);
    fireEvent.press(view.getByRole("checkbox", { name: "Add Pull Ups to superset" }));
    fireEvent.press(view.getByRole("button", { name: "CREATE SUPERSET" }));
    expect(view.getByText("SUPERSET A")).toBeTruthy();
    expect(view.getByText("0/2 rounds completed")).toBeTruthy();
    expect(view.getByText("Superset A · Round 1 of 2")).toBeTruthy();
    fireEvent.press(view.getByText("COMPLETE SET"));
    expect(view.getByText("0/2 rounds completed")).toBeTruthy();
    fireEvent.press(view.getByText("COMPLETE ROUND"));
    expect(view.getByText("1/2 rounds completed")).toBeTruthy();
    expect(view.getByText("Superset A · Round 2 of 2")).toBeTruthy();
  });

  it("adds to a superset only before it starts", () => {
    setupPair(true);
    const draft = useWorkoutStore.getState().activeWorkoutDraft!;
    const squat = { ...draft.exercises[0], id: "squat", name: "Squat", supersetId: undefined, sets: [{ id: "s1" }, { id: "s2" }] };
    useWorkoutStore.setState({ activeWorkoutDraft: { ...draft, exercises: [...draft.exercises, squat] } });
    const view = render(<ActiveWorkout />);
    fireEvent.press(view.getByText("Add Exercises"));
    fireEvent.press(view.getByRole("checkbox", { name: "Add Squat to superset" }));
    fireEvent.press(view.getByRole("button", { name: "ADD TO SUPERSET" }));
    expect(useWorkoutStore.getState().activeWorkoutDraft?.exercises.every((exercise) => exercise.supersetId === "pair")).toBe(true);
    expect(view.getByText("A3")).toBeTruthy();
    fireEvent.press(view.getByText("COMPLETE SET"));
    expect(view.queryByText("Add Exercises")).toBeNull();
  });

  it("explains why a timed partner cannot be paired", () => {
    setupPair(false);
    useWorkoutStore.setState({ durationSetTimer: { exerciseId: "exercise-2", setId: "1-1", status: "running",
      startedAtMs: 1, expiresAtMs: Date.now() + 30000, durationSeconds: 30, pausedRemainingSeconds: null } });
    const view = render(<ActiveWorkout />);
    fireEvent.press(view.getAllByText("Create Superset")[0]);
    expect(view.queryByRole("checkbox", { name: "Add Pull Ups to superset" })).toBeNull();
    expect(view.getByText(/Only ungrouped exercises with no completed sets/)).toBeTruthy();
    fireEvent.press(view.getByRole("button", { name: "Close" }));
    expect(useWorkoutStore.getState().activeWorkoutDraft?.exercises[0].supersetId).toBeUndefined();
  });

  it("adds paired rounds and preserves progress when separating", () => {
    setupPair(true);
    const view = render(<ActiveWorkout />);
    fireEvent.press(view.getByText("COMPLETE SET"));
    expect(view.getAllByText("ADD ROUND")).toHaveLength(1);
    fireEvent.press(view.getByText("ADD ROUND"));
    expect(useWorkoutStore.getState().activeWorkoutDraft?.exercises.map((exercise) => exercise.sets.length)).toEqual([3, 3]);
    fireEvent.press(view.getByText("Separate Exercises"));
    expect(view.queryByText("SUPERSET A")).toBeNull();
    expect(useWorkoutStore.getState().workoutProgress?.["exercise-1"].sets).toEqual([{ id: "0-1" }]);
    expect(useWorkoutStore.getState().currentExerciseIndex).toBe(1);
  });

  it("rechecks round safety if a set completes while removal confirmation is open", () => {
    setupPair(true);
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    const view = render(<ActiveWorkout />);
    fireEvent.press(view.getByText("Remove Last Round"));
    const confirm = alert.mock.calls[0][2]!.find((button) => button.text === "Remove Round")!;
    act(() => useWorkoutStore.getState().updateWorkoutProgress({ exerciseId: "exercise-1", sets: [{ id: "0-2" }] }));
    act(() => confirm.onPress!());
    expect(alert).toHaveBeenLastCalledWith("Unable to Edit Workout", expect.stringContaining("cannot be removed"));
    expect(useWorkoutStore.getState().activeWorkoutDraft?.exercises[0].sets).toHaveLength(2);
    alert.mockRestore();
  });

  it("deletes a whole group only after confirmation and handles an empty workout", () => {
    setupPair(true);
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    const view = render(<ActiveWorkout />);
    fireEvent.press(view.getByText("Delete All Exercises"));
    expect(useWorkoutStore.getState().activeWorkoutDraft?.exercises).toHaveLength(2);
    act(() => alert.mock.calls[0][2]!.find((button) => button.text === "Delete All")!.onPress!());
    expect(useWorkoutStore.getState().activeWorkoutDraft?.exercises).toEqual([]);
    expect(useWorkoutStore.getState().currentExerciseIndex).toBe(0);
    expect(useWorkoutStore.getState().isWorkoutComplete).toBe(false);
    alert.mockRestore();
  });

  it.each([0, 1, 2])("creates a custom exercise with %i existing exercises while the timer updates", async (count) => {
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
    fireEvent.press(view.getByRole("button", { name: "SAVE & ADD EXERCISE" }));
    await waitFor(() => expect(useWorkoutStore.getState().activeWorkoutDraft?.exercises).toHaveLength(count + 1));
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

  it.each([["recovery", true], ["strength", false]] as const)(
    "opens the exercise list for a %s workout with recoveryFirst %s",
    (workoutType, recoveryFirst) => {
      useWorkoutStore.setState({ activeWorkoutDraft: { ...makeActiveWorkoutDraft(), workoutType, exercises: [] } });
      const view = render(<ActiveWorkout />);
      fireEvent.press(view.getByText("Add Exercise"));
      expect(view.UNSAFE_getByType(AddExerciseSheet).props.recoveryFirst).toBe(recoveryFirst);
    },
  );

  it("finishes a completion-only activity in one tap, with no sets, rest or superset options", () => {
    const draft = makeActiveWorkoutDraft();
    draft.exercises = [
      { ...draft.exercises[0], name: "Yoga", metricType: "completion", sets: [{ id: "yoga-1" }] },
      draft.exercises[1],
    ];
    useWorkoutStore.setState({ activeWorkoutDraft: draft, workoutProgress: {} });
    const view = render(<ActiveWorkout />);
    expect(view.getByText("In progress")).toBeTruthy();
    expect(view.queryByText(/^ADD (SET|ROUND)$/)).toBeNull();
    expect(view.queryByText("Rest Timer")).toBeNull();
    expect(view.queryByText("Change Metric")).toBeNull();
    // Only the other exercise can start a superset, and Yoga can't be picked as its partner.
    fireEvent.press(view.getByText("Create Superset"));
    expect(view.queryByRole("checkbox", { name: "Add Yoga to superset" })).toBeNull();

    fireEvent.press(view.getByText("FINISH ACTIVITY"));
    expect(useWorkoutStore.getState().workoutProgress?.["exercise-1"].completed).toBe(true);
    expect(useWorkoutStore.getState().currentExerciseIndex).toBe(1);
  });

  describe("when the connection drops while saving", () => {
    const connectionError = () => Object.assign(new Error("internal"), { code: "functions/internal" });
    const finishedDraft = () => ({ ...makeActiveWorkoutDraft(), finishedAtMs: 5, finishedDurationSec: 420 }) as any;
    const waitingMessage = "Couldn’t save your workout yet";
    let logWorkout: jest.Mock;
    let appStateListeners: ((state: any) => void)[];

    beforeEach(() => {
      jest.useFakeTimers();
      appStateListeners = [];
      jest.mocked(AppState.addEventListener).mockImplementation((_, listener) => {
        appStateListeners.push(listener as any);
        return { remove: jest.fn() } as any;
      });
      // Like the real store: the finish is locked before the request is sent.
      logWorkout = jest.fn(async () => {
        useWorkoutStore.setState({ activeWorkoutDraft: finishedDraft() });
        throw connectionError();
      });
      useWorkoutStore.setState({ isWorkoutComplete: true, logWorkout });
    });
    afterEach(() => jest.useRealTimers());

    const failFirstSave = async () => {
      const view = render(<ActiveWorkout />);
      await act(async () => { fireEvent.press(view.getByText("COMPLETE WORKOUT")); });
      return view;
    };

    it("explains the problem without a raw error, then retries on its own", async () => {
      const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
      alert.mockClear();
      const view = await failFirstSave();
      expect(view.getByText(waitingMessage)).toBeTruthy();
      expect(view.queryByText("internal")).toBeNull();

      await act(async () => { jest.advanceTimersByTime(20_000); });
      expect(logWorkout).toHaveBeenCalledTimes(2);
      expect(alert).not.toHaveBeenCalled();

      logWorkout.mockResolvedValue(makeCompleteWorkoutResponse());
      await act(async () => { jest.advanceTimersByTime(20_000); });
      expect(mockReplace).toHaveBeenCalledWith("/(protected)/workoutComplete");
    });

    it("retries when the app comes back to the foreground", async () => {
      await failFirstSave();
      await act(async () => { appStateListeners.forEach((listener) => listener("active")); });
      expect(logWorkout).toHaveBeenCalledTimes(2);
    });

    it("retries right away when the app reopens with an unsaved finished workout", async () => {
      useWorkoutStore.setState({ activeWorkoutDraft: finishedDraft() });
      const view = render(<ActiveWorkout />);
      await act(async () => {});
      expect(logWorkout).toHaveBeenCalledTimes(1);
      expect(view.getByText(/07:00/)).toBeTruthy();
    });

    it("unlocks the workout and stops retrying when the user keeps training", async () => {
      const view = await failFirstSave();
      fireEvent.press(view.getByText("Keep Training"));
      expect(view.queryByText(waitingMessage)).toBeNull();
      expect(useWorkoutStore.getState().activeWorkoutDraft?.finishedAtMs).toBeUndefined();
      await act(async () => { jest.advanceTimersByTime(60_000); });
      expect(logWorkout).toHaveBeenCalledTimes(1);
    });
  });
});

// Match the safe-area context provided by the app root.
jest.mock("react-native-safe-area-context", () => ({
  ...jest.requireActual("react-native-safe-area-context"),
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 34, left: 0 }),
}));

jest.mock("@/services/timer-audio", () => ({ playTimerBell: jest.fn() }));
