import ConfirmWorkout from "@/app/(protected)/(tabs)/(workout)/confirmWorkout";
import { useWorkoutStore } from "@/stores/workout-store";
import { fireEvent, render } from "@testing-library/react-native";
import React from "react";
import { resetWorkoutStore } from "../../test-utils/reset-workout-store";
import { makeInitialWorkout } from "../../test-utils/workout-fixtures";

const mockBack = jest.fn();
const mockRedirect = jest.fn((props: any) => null);

jest.mock("expo-router", () => ({
  useRouter: () => ({
    back: mockBack,
  }),
  Redirect: (props: any) => {
    mockRedirect(props);
    return null;
  },
}));

jest.mock("uuid", () => ({
  v4: () => "mock-session-id",
}));

jest.mock("@/stores/user-store", () => ({
  useUserStore: () => ({
    user: {
      uid: "user-1",
    },
  }),
}));

describe("confirmWorkout", () => {
  beforeEach(() => {
    resetWorkoutStore();
    jest.clearAllMocks();
  });

  it("redirects to buildWorkout if initialWorkout is missing", () => {
    render(<ConfirmWorkout />);

    expect(mockRedirect).toHaveBeenCalledWith(
      expect.objectContaining({
        href: "/(protected)/(tabs)/(workout)/buildWorkout",
      }),
    );
  });

  it("renders workout preview when initial workout exists", () => {
    useWorkoutStore.setState({
      initialWorkout: makeInitialWorkout(),
    });

    const { getByText } = render(<ConfirmWorkout />);

    expect(getByText("READY TO\nBEGIN?")).toBeTruthy();
    expect(getByText("Bench Press")).toBeTruthy();
    expect(getByText("Pull Ups")).toBeTruthy();
  });

  it("starts workout when START WORKOUT is pressed", () => {
    const startWorkoutSpy = jest.spyOn(useWorkoutStore.getState(), "startWorkout");

    useWorkoutStore.setState({
      initialWorkout: makeInitialWorkout(),
    });

    const { getByText } = render(<ConfirmWorkout />);
    fireEvent.press(getByText("START WORKOUT"));

    expect(startWorkoutSpy).toHaveBeenCalledWith({
      name: "Strength Workout",
      sessionId: "mock-session-id-workout",
      uid: "user-1",
      exercises: expect.any(Array),
      workoutType: "strength",
    });
  });

  it("goes back when GO BACK is pressed", () => {
    useWorkoutStore.setState({
      initialWorkout: makeInitialWorkout(),
    });

    const { getByText } = render(<ConfirmWorkout />);
    fireEvent.press(getByText("GO BACK"));

    expect(mockBack).toHaveBeenCalled();
  });

  it("lists a completion-only activity without a set count", () => {
    const initial = makeInitialWorkout();
    initial.exercises = [{ ...initial.exercises[0], name: "Yoga", metricType: "completion", sets: [{ id: "1" }] }];
    useWorkoutStore.getState().setInitialWorkout(initial);
    const view = render(<ConfirmWorkout />);
    expect(view.getByText("Activity")).toBeTruthy();
    expect(view.queryByText("1 set")).toBeNull();
  });

  it("shows a superset and starts with its relationship intact", () => {
    const initial = makeInitialWorkout();
    initial.exercises = initial.exercises.map((exercise) => ({ ...exercise, supersetId: "pair" }));
    useWorkoutStore.getState().setInitialWorkout(initial);
    const view = render(<ConfirmWorkout />);
    expect(view.getByText("SUPERSET A")).toBeTruthy();
    expect(view.getByText("A1")).toBeTruthy();
    expect(view.getByText("A2")).toBeTruthy();
    expect(view.getByText("1 round")).toBeTruthy();
    fireEvent.press(view.getByText("START WORKOUT"));
    expect(useWorkoutStore.getState().activeWorkoutDraft?.exercises.map((exercise) => exercise.supersetId)).toEqual(["pair", "pair"]);
  });
});
