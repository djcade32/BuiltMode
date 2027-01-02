import RunTracker from "@/components/workout/RunTracker";
import type { ActiveRun } from "@/lib/utils/runTracker";
import { hasAskedForLocation, startRun } from "@/services/run-location-service";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import React from "react";
import { makeExercise } from "../../test-utils/workout-fixtures";

jest.unmock("@/components/ui/ThemedButton");
const mockActions = { pauseRun: jest.fn(), resumeRun: jest.fn(), finishRun: jest.fn() };
jest.mock("@/stores/workout-store", () => ({ useWorkoutStore: { getState: () => mockActions } }));
jest.mock("@/services/run-location-service", () => ({
  hasAskedForLocation: jest.fn().mockResolvedValue(true),
  startRun: jest.fn().mockResolvedValue(undefined),
}));

const NOW = 2_000_000;
const outdoor = makeExercise({ id: "run", name: "Outdoor Running", metricType: "distance", units: "mi", sets: [{ id: "1" }] });
const point = { latitude: 40, longitude: -75, timestampMs: NOW, accuracyMeters: 5 };
const run: ActiveRun = {
  exerciseId: "run", setId: "1", usesGps: true, startedAtMs: NOW - 1_062_000, previousElapsedMs: 0, distanceMeters: 3234.8, lastPoint: point,
};
const onEnterManually = jest.fn();
const show = (activeRun: ActiveRun | null, exercise = outdoor, set = { id: "1" }) =>
  render(<RunTracker exercise={exercise} set={set} run={activeRun} lastSet={null} onEnterManually={onEnterManually} />);

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers({ now: NOW });
});
afterEach(() => jest.useRealTimers());

test("starts a run once, or lets the user type it in", async () => {
  show(null);
  fireEvent.press(screen.getByText("Enter it myself"));
  expect(onEnterManually).toHaveBeenCalledTimes(1);
  fireEvent.press(screen.getByText("START RUN"));
  fireEvent.press(screen.getByText("START RUN"));
  await waitFor(() => expect(screen.getByText("Enter it myself")).toBeEnabled());
  expect(startRun).toHaveBeenCalledTimes(1);
  expect(startRun).toHaveBeenCalledWith(outdoor, "1");
  expect(screen.queryByText("Measure your distance")).toBeNull();
});

test("explains location before the phone asks for it, then starts the run", async () => {
  jest.mocked(hasAskedForLocation).mockResolvedValueOnce(false);
  show(null);
  fireEvent.press(screen.getByText("START RUN"));
  expect(await screen.findByText("Measure your distance")).toBeTruthy();
  expect(startRun).not.toHaveBeenCalled();
  fireEvent.press(screen.getByText("CONTINUE"));
  await waitFor(() => expect(startRun).toHaveBeenCalledWith(outdoor, "1"));
  expect(screen.queryByText("Measure your distance")).toBeNull();
});

test("a treadmill run starts without mentioning location", async () => {
  show(null, { ...outdoor, exerciseId: "running-treadmill" });
  fireEvent.press(screen.getByText("START RUN"));
  await waitFor(() => expect(startRun).toHaveBeenCalledTimes(1));
  expect(hasAskedForLocation).not.toHaveBeenCalled();
});

test("shows a planned distance before starting", () => {
  show(null, outdoor, { id: "1", distanceMiles: 5 } as any);
  expect(screen.getByText("Planned: 5 mi")).toBeTruthy();
});

test("counts up with distance and pace while running", () => {
  show(run);
  expect(screen.getByTestId("run-time")).toHaveTextContent("17:42");
  expect(screen.getByLabelText("Distance: 2.01 mi")).toBeTruthy();
  expect(screen.getByLabelText("Pace: 8:48 /mi")).toBeTruthy();
  expect(screen.getByText("GPS on")).toBeTruthy();
  act(() => jest.advanceTimersByTime(3000));
  expect(screen.getByTestId("run-time")).toHaveTextContent("17:45");
  fireEvent.press(screen.getByText("PAUSE"));
  expect(mockActions.pauseRun).toHaveBeenCalledTimes(1);
  fireEvent.press(screen.getByText("FINISH"));
  expect(mockActions.finishRun).toHaveBeenCalledTimes(1);
});

test("a paused run holds its time until resumed", () => {
  show({ ...run, startedAtMs: null, previousElapsedMs: 1_062_000, lastPoint: null });
  act(() => jest.advanceTimersByTime(5000));
  expect(screen.getByTestId("run-time")).toHaveTextContent("17:42");
  expect(screen.getByText("PAUSED")).toBeTruthy();
  fireEvent.press(screen.getByText("RESUME"));
  expect(mockActions.resumeRun).toHaveBeenCalledTimes(1);
});

test("says when GPS isn't ready or isn't available", () => {
  const view = show({ ...run, lastPoint: null });
  expect(screen.getByText("Finding GPS…")).toBeTruthy();
  view.unmount();
  show({ ...run, usesGps: false });
  expect(screen.getByText(/allow precise location/)).toBeTruthy();
  expect(screen.queryByText("Distance (mi)")).toBeNull();
});

test("a treadmill run shows only its time", () => {
  show({ ...run, usesGps: false }, { ...outdoor, exerciseId: "running-treadmill" });
  expect(screen.getByText("Time")).toBeTruthy();
  expect(screen.queryByText(/allow precise location/)).toBeNull();
  expect(screen.queryByText("Distance (mi)")).toBeNull();
});
