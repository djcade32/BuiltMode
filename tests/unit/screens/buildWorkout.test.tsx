import AddExerciseSheet from "@/components/workout/AddExerciseSheet";
import BuildExerciseItem from "@/components/workout/BuildExerciseItem";
import { BottomSheetModal } from "@gorhom/bottom-sheet";
import { makeExercise, makeInitialWorkout } from "../../test-utils/workout-fixtures";
import { v4 as uuidv4 } from "uuid";
import BuildWorkout from "@/app/(protected)/(tabs)/(workout)/buildWorkout";
import { useWorkoutStore } from "@/stores/workout-store";
import { act, fireEvent, render, waitFor, within } from "@testing-library/react-native";
import React from "react";
import { Alert, FlatList, TextInput } from "react-native";
import { KeyboardController } from "react-native-keyboard-controller";
import Toast from "react-native-toast-message";
import { resetWorkoutStore } from "../../test-utils/reset-workout-store";

jest.unmock("@/components/workout/BuildExerciseItem");
jest.mock("react-native-safe-area-context", () => ({
  ...jest.requireActual("react-native-safe-area-context"),
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 34, left: 0 }),
}));
jest.mock("react-native-gesture-handler", () => ({
  ...jest.requireActual("react-native-gesture-handler"),
  Pressable: jest.requireActual("react-native").Pressable,
  GestureHandlerRootView: jest.requireActual("react-native").View,
}));
jest.mock("@/components/workout/exerciseSetItems/WeightAndRepsSetItem", () => () => null);
jest.mock("@/components/workout/exerciseSetItems/RepsOnlySetItem", () => () => null);
jest.mock("@/components/workout/exerciseSetItems/DurationSetItem", () => () => null);
jest.mock("@/components/workout/exerciseSetItems/DistanceSetItem", () => () => null);
jest.mock("@expo/vector-icons", () => ({
  MaterialIcons: "MaterialIcons", MaterialCommunityIcons: "MaterialCommunityIcons", Entypo: "Entypo", FontAwesome6: "FontAwesome6",
  FontAwesome5: "FontAwesome5", Ionicons: "Ionicons", Feather: "Feather",
}));
let mockLastWorkouts: Record<string, any[]> = {};
jest.mock("@/hooks/workouts/useExerciseStats", () => ({ useLastWorkouts: () => mockLastWorkouts }));
let mockListProps: any;
const mockPush = jest.fn();
jest.mock("expo-router/react-navigation", () => ({ useIsFocused: () => true }));
jest.mock("expo-router/js-tabs", () => ({ useBottomTabBarHeight: () => 70 }));
const mockBack = jest.fn();
const mockInvalidateQueries = jest.fn();

jest.mock("expo-router", () => ({
  useRouter: () => ({
    push: mockPush,
    back: mockBack,
  }),
}));

jest.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({
    invalidateQueries: mockInvalidateQueries,
  }),
}));

jest.mock("@/stores/user-store", () => ({
  useUserStore: () => ({
    user: { uid: "user-123" },
  }),
}));

jest.mock("react-native-toast-message", () => ({
  show: jest.fn(),
}));

jest.mock("react-native-draggable-flatlist", () => {
  const React = require("react");
  const { View } = require("react-native");

  const MockDraggableFlatList = React.forwardRef(
    (props: any, ref: any) => {
      mockListProps = props;
      const { data = [], renderItem, ListFooterComponent, ListFooterComponentStyle } = props;
      React.useImperativeHandle(ref, () => ({
        scrollToEnd: jest.fn(),
        scrollToIndex: jest.fn(),
      }));

      return (
        <View>
          {data.map((item: any, index: number) => (
            <React.Fragment key={item.id ?? index}>
              {renderItem({ item, index, drag: jest.fn(), isActive: false })}
            </React.Fragment>
          ))}
          {ListFooterComponent ? (
            <View style={ListFooterComponentStyle}>
              <ListFooterComponent />
            </View>
          ) : null}
        </View>
      );
    },
  );
  MockDraggableFlatList.displayName = "MockDraggableFlatList";

  return {
    __esModule: true,
    default: MockDraggableFlatList,
    ScaleDecorator: ({ children }: any) => <>{children}</>,
  };
});

describe("BuildWorkout", () => {
  it("provides a keyboard dismiss button without starting a workout", () => {
    const view = render(<BuildWorkout />);
    fireEvent.press(view.getByRole("button", { name: "Dismiss keyboard" }));
    expect(KeyboardController.dismiss).toHaveBeenCalledTimes(1);
    expect(useWorkoutStore.getState().activeWorkoutDraft).toBeNull();
  });
  beforeEach(() => {
    resetWorkoutStore();
    jest.clearAllMocks();
    mockLastWorkouts = {};
    let nextId = 0;
    jest.mocked(uuidv4).mockImplementation(() => `generated-${nextId++}` as any);

    jest.spyOn(useWorkoutStore.getState(), "saveWorkoutAsTemplate").mockResolvedValue({
      id: "template-123",
      name: "Strength Workout",
      workoutType: "strength",
      exercises: [],
      notes: "",
    } as any);
  });

  const setupExercises = (grouped = false) => {
    const exercises = ["Press", "Row", "Squat"].map((name, index) => makeExercise({
      id: name, name, units: "kg", notes: `${name} note`,
      ...(grouped && index < 2 ? { supersetId: "pair" } : {}),
      sets: [{ id: `${name}1`, weight: 20, reps: 8 }, { id: `${name}2`, weight: 25, reps: 6 }],
    }));
    useWorkoutStore.getState().setInitialWorkout({ name: "Workout", workoutType: "strength", exercises });
    return exercises;
  };
  it("changes the workout type from the sheet and starts the workout with it", () => {
    const view = render(<BuildWorkout />);
    fireEvent.press(view.getByRole("button", { name: "Workout type, Strength" }));
    expect(view.getByRole("radio", { name: /^Strength/, checked: true })).toBeTruthy();
    fireEvent.press(view.getByRole("radio", { name: /^Recovery/ }));
    expect(view.getByRole("button", { name: "Workout type, Recovery" })).toBeTruthy();
    expect(view.getByText("Recovery Workout")).toBeTruthy();
    fireEvent.press(view.getByText("START WORKOUT EMPTY"));
    expect(useWorkoutStore.getState().activeWorkoutDraft).toMatchObject({ workoutType: "recovery" });
  });

  it.each([["recovery", true], ["strength", false]] as const)(
    "opens the exercise list for a %s workout with recoveryFirst %s",
    (workoutType, recoveryFirst) => {
      useWorkoutStore.getState().setInitialWorkout({ name: "Workout", workoutType, exercises: [] });
      const view = render(<BuildWorkout />);
      fireEvent.press(view.getByText("ADD EXERCISE"));
      expect(view.UNSAFE_getByType(AddExerciseSheet).props.recoveryFirst).toBe(recoveryFirst);
    },
  );

  it("shows a template's real type when the sheet doesn't offer it", () => {
    useWorkoutStore.getState().setInitialWorkout({ name: "Handstands", workoutType: "skill", exercises: [] });
    const view = render(<BuildWorkout />);
    fireEvent.press(view.getByRole("button", { name: "Workout type, Skill" }));
    expect(view.queryByRole("radio", { checked: true })).toBeNull();
  });

  it("configures rest through the menu and clears the display", () => {
    setupExercises();
    const view = render(<BuildWorkout />);
    expect(view.queryByText(/Rest between sets:/)).toBeNull();
    fireEvent.press(view.getAllByText("Rest Timer")[0]);
    fireEvent.press(view.getByLabelText("Set rest to 1:30"));
    fireEvent.press(view.getByText("SAVE REST TIMER"));
    expect(view.getByText("Rest between sets: 1:30")).toBeTruthy();
    fireEvent.press(view.getAllByText("Rest Timer")[0]);
    fireEvent.press(view.getByText("CLEAR REST TIMER"));
    expect(view.queryByText(/Rest between sets:/)).toBeNull();
  });

  it("sets rest once at the superset level", () => {
    setupExercises(true);
    const view = render(<BuildWorkout />);
    fireEvent.press(view.getAllByText("Rest Timer")[0]);
    expect(view.getByText("Configure rest between rounds.")).toBeTruthy();
    fireEvent.press(view.getByLabelText("Set rest to 2:00"));
    fireEvent.press(view.getByText("SAVE REST TIMER"));
    expect(view.getAllByText("Rest between rounds: 2:00")).toHaveLength(1);
    expect(view.queryByText(/Rest between sets:/)).toBeNull();
  });

  describe("previous results", () => {
    // Weight and distance uses the real inputs in this file, so filling in the sets below is covered too.
    const setupCarry = () => {
      const carry = makeExercise({
        id: "carry", exerciseId: "farmers-carry", name: "Farmer’s Carry", metricType: "weight_distance",
        units: "lbs", distanceUnit: "yd",
        sets: ["c1", "c2", "c3"].map((id) => ({ id, weight: 100, distanceMiles: 20 })),
      });
      useWorkoutStore.getState().setInitialWorkout({ name: "Workout", workoutType: "strength", exercises: [carry] });
      mockLastWorkouts = {
        "farmers-carry": [{
          sessionId: "past", workoutLocalDate: "2025-12-19", completedAt: { seconds: 0, nanoseconds: 0 },
          exercises: [{ ...carry, sets: [
            { id: "p1", weight: 120, distanceMiles: 40 }, { id: "p2", weight: 110, distanceMiles: 40 },
          ] }],
        }],
      };
      return render(<BuildWorkout />);
    };
    const savedSets = (view: ReturnType<typeof render>) => {
      fireEvent.press(view.getByText("COMPLETE BUILD"));
      return useWorkoutStore.getState().initialWorkout!.exercises[0].sets
        .map(({ weight, distanceMiles }) => [weight, distanceMiles]);
    };

    it("shows the headings and a previous result for each set without changing the plan", () => {
      const view = setupCarry();
      ["SET", "PREVIOUS", "LBS", "YD", "120 × 40", "110 × 40", "—"].forEach((text) =>
        expect(view.getByText(text)).toBeTruthy());
      expect(savedSets(view)).toEqual([[100, 20], [100, 20], [100, 20]]);
    });

    it("fills unchanged sets below, like typing does", () => {
      const view = setupCarry();
      fireEvent.press(view.getByText("120 × 40"));
      expect(savedSets(view)).toEqual([[120, 40], [120, 40], [120, 40]]);
    });

    it("keeps a filled-in set when a set above it changes later", () => {
      const view = setupCarry();
      fireEvent.press(view.getByText("110 × 40"));
      fireEvent.press(view.getByText("120 × 40"));
      expect(savedSets(view)).toEqual([[120, 40], [110, 40], [110, 40]]);
    });
  });

  describe("workout note", () => {
    const setupNote = (exercises = [makeExercise({ metricType: "weight_distance", distanceUnit: "yd" })]) => {
      useWorkoutStore.getState().setInitialWorkout({ ...makeInitialWorkout({ exercises }), notes: "Warm up first" });
      return render(<BuildWorkout />);
    };

    it("scrolls with the exercises and opens the note editor", () => {
      const view = setupNote();
      const list = within(view.UNSAFE_getByType(FlatList));
      expect(list.getByText("Warm up first")).toBeTruthy();
      fireEvent.press(list.getByText("Warm up first"));
      expect(view.getByDisplayValue("Warm up first")).toBeTruthy();
    });

    it("stays in place while a set is being edited", () => {
      const view = setupNote();
      const list = within(view.UNSAFE_getByType(FlatList));
      fireEvent(list.UNSAFE_getAllByType(TextInput)[0], "focus");
      expect(view.queryByText("WORKOUT TYPE")).toBeNull();
      expect(view.getByText("Warm up first")).toBeTruthy();
    });

    it("still shows when there are no exercises", () => {
      const view = setupNote([]);
      expect(view.getByText("Start empty or build first")).toBeTruthy();
      expect(view.getByText("Warm up first")).toBeTruthy();
    });
  });

  const savedExercises = () => useWorkoutStore.getState().initialWorkout!.exercises;

  it("pairs existing exercises, adds a round to both, and preserves data when separated", () => {
    const original = setupExercises();
    const view = render(<BuildWorkout />);
    fireEvent.press(view.getAllByText("Create Superset")[0]);
    fireEvent.press(view.getByRole("checkbox", { name: "Add Row to superset" }));
    fireEvent.press(view.getByRole("button", { name: "CREATE SUPERSET" }));
    expect(view.getByText("SUPERSET A")).toBeTruthy();
    expect(view.getByText("A1")).toBeTruthy();
    expect(view.getByText("A2")).toBeTruthy();
    expect(view.getAllByText("ADD SET")).toHaveLength(1);
    expect(view.queryByText("Switch Exercise Order")).toBeNull();
    fireEvent.press(view.getByText("ADD ROUND"));
    expect(view.getByText("2 exercises · 3 rounds")).toBeTruthy();
    fireEvent.press(view.getByText("Remove Last Round"));
    fireEvent.press(view.getByText("Separate Exercises"));
    fireEvent.press(view.getByText("COMPLETE BUILD"));
    expect(savedExercises()).toEqual(original);
  });

  it("creates a superset of three, then keeps the remaining pair when one is deleted", () => {
    setupExercises();
    const view = render(<BuildWorkout />);
    fireEvent.press(view.getAllByText("Create Superset")[0]);
    fireEvent.press(view.getByRole("checkbox", { name: "Add Squat to superset" }));
    fireEvent.press(view.getByRole("checkbox", { name: "Add Row to superset" }));
    fireEvent.press(view.getByRole("button", { name: "CREATE SUPERSET" }));
    expect(view.getByText("3 exercises · 2 rounds")).toBeTruthy();
    expect(view.getByText("A1 → A2 → A3 → Rest · Repeat 2 times")).toBeTruthy();
    fireEvent.press(view.getAllByText("Delete Exercise")[0]);
    expect(view.getByText("2 exercises · 2 rounds")).toBeTruthy();
    fireEvent.press(view.getByText("COMPLETE BUILD"));
    expect(savedExercises().map((exercise) => exercise.id)).toEqual(["Squat", "Row"]);
  });

  it("adds an exercise to an existing superset", () => {
    setupExercises(true);
    const view = render(<BuildWorkout />);
    fireEvent.press(view.getByText("Add Exercises"));
    fireEvent.press(view.getByRole("checkbox", { name: "Add Squat to superset" }));
    fireEvent.press(view.getByRole("button", { name: "ADD TO SUPERSET" }));
    expect(view.getByText("3 exercises · 2 rounds")).toBeTruthy();
    fireEvent.press(view.getByText("COMPLETE BUILD"));
    expect(savedExercises().every((exercise) => exercise.supersetId === "pair")).toBe(true);
  });

  it("canceling creation leaves exercise data unchanged", () => {
    const original = setupExercises();
    const view = render(<BuildWorkout />);
    fireEvent.press(view.getAllByText("Create Superset")[0]);
    fireEvent.press(view.getByRole("checkbox", { name: "Add Row to superset" }));
    fireEvent.press(view.getByRole("button", { name: "Close" }));
    fireEvent.press(view.getByText("COMPLETE BUILD"));
    expect(savedExercises()).toEqual(original);
  });

  it("fills only missing sets after confirmation and moves a nonadjacent partner", () => {
    const original = setupExercises();
    original[2] = { ...original[2], sets: original[2].sets.slice(0, 1) };
    useWorkoutStore.getState().setInitialWorkout({ name: "Workout", workoutType: "strength", exercises: original });
    const view = render(<BuildWorkout />);
    fireEvent.press(view.getAllByText("Create Superset")[0]);
    fireEvent.press(view.getByRole("checkbox", { name: "Add Squat to superset" }));
    fireEvent.press(view.getByText("ADD 1 SET & CREATE SUPERSET"));
    fireEvent.press(view.getByText("COMPLETE BUILD"));
    const result = savedExercises();
    expect(result.map((exercise) => exercise.id)).toEqual(["Press", "Squat", "Row"]);
    expect(result[0].sets).toEqual(original[0].sets);
    expect(result[1].sets).toEqual([original[2].sets[0], { id: expect.any(String) }]);
    expect(result[1].notes).toBe("Squat note");
    expect(result[2]).toEqual(original[1]);
  });

  it("saves grouping in templates and only offers pairing on standalone cards", async () => {
    const original = setupExercises(true);
    const view = render(<BuildWorkout />);
    expect(view.getAllByText("Create Superset")).toHaveLength(1);
    fireEvent.press(view.getByText("Save As Template"));
    await waitFor(() => expect(useWorkoutStore.getState().saveWorkoutAsTemplate).toHaveBeenCalledWith(
      expect.objectContaining({ exercises: original }),
    ));
  });

  it.each([false, true])("applies the draft order only on Done (superset: %s)", (grouped) => {
    const original = setupExercises(grouped);
    const view = render(<BuildWorkout />);
    const builderOrder = () => view.UNSAFE_getAllByType(BuildExerciseItem).map((card) => card.props.exercise);
    expect(view.queryByRole("button", { name: /^Move / })).toBeNull();
    fireEvent.press(view.getByText("Reorder Exercises"));
    expect(mockListProps.data).toHaveLength(grouped ? 2 : 3);
    act(() => mockListProps.onDragEnd({ data: [...mockListProps.data].reverse() }));
    expect(builderOrder()).toEqual(original);
    fireEvent.press(view.getByRole("button", { name: "DONE" }));
    const expected = grouped ? [original[2], original[0], original[1]] : [...original].reverse();
    expect(builderOrder()).toEqual(expected);
    fireEvent.press(view.getByText("COMPLETE BUILD"));
    expect(savedExercises()).toEqual(expected);
    fireEvent.press(view.getByText("Reorder Exercises"));
    expect(mockListProps.data.flatMap((group: any) => group.exercises)).toEqual(expected);
  });

  // The sheet library calls onDismiss when the user swipes the sheet down or taps the backdrop.
  it.each([
    ["Close", (view: ReturnType<typeof render>) => fireEvent.press(view.getByLabelText("Close"))],
    ["swipe or backdrop", (view: ReturnType<typeof render>) =>
      act(() => view.UNSAFE_getByType(BottomSheetModal).props.onDismiss())],
  ])("discards draft changes via %s", (_, dismiss) => {
    const original = setupExercises(true);
    const view = render(<BuildWorkout />);
    fireEvent.press(view.getByText("Reorder Exercises"));
    act(() => mockListProps.onDragEnd({ data: [...mockListProps.data].reverse() }));
    dismiss(view);
    expect(view.queryByText("REORDER EXERCISES")).toBeNull();
    fireEvent.press(view.getByText("Reorder Exercises"));
    expect(mockListProps.data.flatMap((group: any) => group.exercises)).toEqual(original);
    fireEvent.press(view.getByRole("button", { name: "DONE" }));
    fireEvent.press(view.getByText("COMPLETE BUILD"));
    expect(savedExercises()).toEqual(original);
  });

  it("waits for the drag to finish before allowing Done", () => {
    setupExercises();
    const view = render(<BuildWorkout />);
    fireEvent.press(view.getByText("Reorder Exercises"));
    act(() => mockListProps.onDragBegin(0));
    expect(view.getByRole("button", { name: "DONE" }).props.accessibilityState.disabled).toBe(true);
    act(() => mockListProps.onDragEnd({ data: mockListProps.data }));
    expect(view.getByRole("button", { name: "DONE" }).props.accessibilityState.disabled).toBe(false);
  });

  it("confirms removal of entered round values and retains at least one round", () => {
    setupExercises(true);
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    const view = render(<BuildWorkout />);
    fireEvent.press(view.getByText("Remove Last Round"));
    expect(view.getByText("2 exercises · 2 rounds")).toBeTruthy();
    act(() => alert.mock.calls[0][2]!.find((button) => button.text === "Remove Round")!.onPress!());
    expect(view.getByText("2 exercises · 1 round")).toBeTruthy();
    fireEvent.press(view.getByText("Remove Last Round"));
    expect(view.getByText("2 exercises · 1 round")).toBeTruthy();
    alert.mockRestore();
  });

  it("requires confirmation to delete both and preserves unrelated exercises", () => {
    const original = setupExercises(true);
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    const view = render(<BuildWorkout />);
    fireEvent.press(view.getByText("Delete All Exercises"));
    expect(view.getByText("SUPERSET A")).toBeTruthy();
    act(() => alert.mock.calls[0][2]!.find((button) => button.text === "Delete All")!.onPress!());
    fireEvent.press(view.getByText("COMPLETE BUILD"));
    expect(savedExercises()).toEqual([original[2]]);
    alert.mockRestore();
  });

  it("deleting a member dissolves the group and preserves its partner", () => {
    const original = setupExercises(true);
    const view = render(<BuildWorkout />);
    fireEvent.press(view.getAllByText("Delete Exercise")[0]);
    fireEvent.press(view.getByText("COMPLETE BUILD"));
    const { supersetId, ...partner } = original[1];
    expect(savedExercises()).toEqual([partner, original[2]]);
  });

  it("metric changes retain the paired round count and do not modify its partner", () => {
    const original = setupExercises(true);
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    const view = render(<BuildWorkout />);
    act(() => view.UNSAFE_getAllByType(BuildExerciseItem)[0].props.onChangeMetricType("Press", "duration"));
    expect(alert).toHaveBeenCalledWith("Change Metric?", expect.any(String), expect.any(Array));
    act(() => alert.mock.calls[0][2]!.find((button) => button.text === "Change Metric")!.onPress!());
    fireEvent.press(view.getByText("COMPLETE BUILD"));
    expect(savedExercises()[0]).toMatchObject({ metricType: "duration", supersetId: "pair" });
    expect(savedExercises()[0].sets).toHaveLength(2);
    expect(savedExercises()[0].sets.every((set) => set.weight === undefined)).toBe(true);
    expect(savedExercises()[1]).toEqual(original[1]);
    alert.mockRestore();
  });

  it("renders empty state initially", () => {
    const { getByText } = render(<BuildWorkout />);

    expect(getByText("Start empty or build first")).toBeTruthy();
    expect(getByText("Begin your workout now and add exercises as you go, or build your workout first.")).toBeTruthy();
  });

  it("opens sheet, adds exercise, and enables build flow", () => {
    const { getByText } = render(<BuildWorkout />);

    fireEvent.press(getByText("ADD EXERCISE"));
    fireEvent.press(getByText("SELECT_EXERCISE"));

    expect(getByText("Sheet Exercise")).toBeTruthy();
  });

  it("sets initial workout and navigates to confirmWorkout when build is completed", () => {
    const setInitialWorkoutSpy = jest.spyOn(useWorkoutStore.getState(), "setInitialWorkout");

    const { getByText } = render(<BuildWorkout />);

    fireEvent.press(getByText("ADD EXERCISE"));
    fireEvent.press(getByText("SELECT_EXERCISE"));
    fireEvent.press(getByText("COMPLETE BUILD"));

    expect(setInitialWorkoutSpy).toHaveBeenCalledWith({
      workoutType: "strength",
      exercises: [
        expect.objectContaining({
          id: "exercise-sheet-1",
          name: "Sheet Exercise",
        }),
      ],
      name: "Strength Workout",
      notes: "",
    });

    expect(mockPush).toHaveBeenCalledWith("/(protected)/(tabs)/(workout)/confirmWorkout");
  });

  it("keeps the crew workout tag when the build is completed", () => {
    const crewWorkout = { crewId: "iron-crew", weekId: "2026-12-14", pickId: "pick-1" };
    useWorkoutStore.getState().setInitialWorkout({ ...makeInitialWorkout(), crewWorkout });
    const { getByText } = render(<BuildWorkout />);
    fireEvent.press(getByText("COMPLETE BUILD"));
    expect(useWorkoutStore.getState().initialWorkout?.crewWorkout).toEqual(crewWorkout);
  });

  it("cancels an overwrite without showing success or refreshing templates", async () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    const save = useWorkoutStore.getState().saveWorkoutAsTemplate as jest.Mock;
    save.mockRejectedValueOnce({ code: "functions/already-exists", details: { templateId: "existing" } });
    const { getByText } = render(<BuildWorkout />);
    fireEvent.press(getByText("ADD EXERCISE"));
    fireEvent.press(getByText("SELECT_EXERCISE"));
    fireEvent.press(getByText("Save As Template"));
    await waitFor(() => expect(alert).toHaveBeenCalledWith("Overwrite template?", expect.any(String), expect.any(Array), expect.any(Object)));
    alert.mock.calls[0][2]![0].onPress!();
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(mockInvalidateQueries).not.toHaveBeenCalled();
    expect(Toast.show).not.toHaveBeenCalled();
    alert.mockRestore();
  });

  it("saves the built workout as a template", async () => {
    const saveTemplateSpy = useWorkoutStore.getState().saveWorkoutAsTemplate as jest.Mock;

    const { getByText } = render(<BuildWorkout />);

    fireEvent.press(getByText("ADD EXERCISE"));
    fireEvent.press(getByText("SELECT_EXERCISE"));
    fireEvent.press(getByText("Save As Template"));

    await waitFor(() => {
      expect(saveTemplateSpy).toHaveBeenCalledWith({
        name: "Strength Workout",
        workoutType: "strength",
        exercises: [
          expect.objectContaining({
            id: "exercise-sheet-1",
            name: "Sheet Exercise",
          }),
        ],
        notes: "",
      });
    });
  });

  it("invalidates templates query after saving template", async () => {
    const { getByText } = render(<BuildWorkout />);

    fireEvent.press(getByText("ADD EXERCISE"));
    fireEvent.press(getByText("SELECT_EXERCISE"));
    fireEvent.press(getByText("Save As Template"));

    await waitFor(() => {
      expect(mockInvalidateQueries).toHaveBeenCalledWith({
        queryKey: ["templates", "user-123"],
      });
    });
  });

  it("shows success toast after saving template", async () => {
    const { getByText } = render(<BuildWorkout />);

    fireEvent.press(getByText("ADD EXERCISE"));
    fireEvent.press(getByText("SELECT_EXERCISE"));
    fireEvent.press(getByText("Save As Template"));

    await waitFor(() => {
      expect(Toast.show).toHaveBeenCalledWith(
        expect.objectContaining({
          type: "success",
          text1: "Workout saved as template",
          props: expect.objectContaining({
            actionText: "View",
          }),
        }),
      );
    });
  });

  it("offers no sets, rest, metric or superset options for a completion-only activity", () => {
    useWorkoutStore.getState().setInitialWorkout(makeInitialWorkout({
      exercises: [makeExercise({ name: "Yoga", metricType: "completion", sets: [{ id: "1" }] })],
    }));
    const view = render(<BuildWorkout />);
    expect(view.getByText("COMPLETION ONLY")).toBeTruthy();
    expect(view.getByText("No sets or reps. Just finish it.")).toBeTruthy();
    for (const label of ["ADD SET", "Rest Timer", "Change Metric", "Create Superset"]) {
      expect(view.queryByText(label)).toBeNull();
    }
  });

  it("toast view action navigates to view templates", async () => {
    const { getByText } = render(<BuildWorkout />);

    fireEvent.press(getByText("ADD EXERCISE"));
    fireEvent.press(getByText("SELECT_EXERCISE"));
    fireEvent.press(getByText("Save As Template"));

    await waitFor(() => {
      expect(Toast.show).toHaveBeenCalled();
    });

    const toastConfig = (Toast.show as jest.Mock).mock.calls[0][0];

    toastConfig.props.action();

    expect(mockPush).toHaveBeenCalledWith("/(protected)/(tabs)/(workout)/viewTemplates");
  });
});
