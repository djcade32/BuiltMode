import { appleHealthExportKey, useAppleHealthExportStore } from "@/stores/apple-health-export-store";
import { retryAppleHealthExport } from "@/services/apple-health-service";
import WorkoutComplete from "@/app/(protected)/workoutComplete";
import WorkoutMilestoneAnnouncements from "@/components/workout/WorkoutMilestoneAnnouncements";
import { useQuery } from "@/hooks/useQuery";
import { getWorkoutPledges } from "@/services/crew-service";
import { publishCompletedWorkoutToFeed } from "@/services/workout-service";
import { useUserStore } from "@/stores/user-store";
import { useAppReviewStore } from "@/stores/app-review-store";
import { useWorkoutStore } from "@/stores/workout-store";
import { act, fireEvent, render, waitFor } from "@testing-library/react-native";
import React from "react";
import * as ImagePicker from "expo-image-picker";
import { Alert, Linking, PixelRatio, Platform, Share } from "react-native";
import AndroidShare from "react-native-share";
import { captureRef, releaseCapture } from "react-native-view-shot";
import { resetWorkoutStore } from "../../test-utils/reset-workout-store";
import {
  makeActiveWorkoutDraft,
  makeCompleteWorkoutResponse,
} from "../../test-utils/workout-fixtures";

const mockInvalidateQueries = jest.fn();
jest.mock("@tanstack/react-query", () => ({
  useQueryClient: () => mockQueryClient,
}));
const mockQueryClient = { invalidateQueries: mockInvalidateQueries };

jest.mock("@/services/apple-health-service", () => ({ retryAppleHealthExport: jest.fn() }));

jest.mock("expo-image-picker", () => ({
  requestCameraPermissionsAsync: jest.fn(),
  launchCameraAsync: jest.fn(),
  CameraType: { front: "front" },
}));
const mockReplace = jest.fn();
const mockRedirect = jest.fn((props: any) => null);

jest.mock("expo-router", () => ({
  useRouter: () => ({
    replace: mockReplace,
  }),
  Redirect: (props: any) => {
    mockRedirect(props);
    return null;
  },
}));

const mockCustomExercises = jest.fn((): any[] => []);
jest.mock("@/hooks/workouts/useCustomExercises", () => ({
  useCustomExercises: () => ({ exercises: mockCustomExercises() }),
}));
jest.mock("@/hooks/useQuery", () => ({
  useQuery: jest.fn(),
}));

jest.mock("@/components/workout/WorkoutMilestoneAnnouncements", () => jest.fn(() => null));
jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock("react-native-view-shot", () => ({
  captureRef: jest.fn().mockResolvedValue("file:///workout-card.png"),
  releaseCapture: jest.fn(),
}));
jest.mock("react-native-share", () => ({
  __esModule: true,
  default: { open: jest.fn().mockResolvedValue({ success: true, message: "" }) },
}));

jest.mock("@/services/crew-service", () => ({ getWorkoutPledges: jest.fn() }));
jest.mock("@/services/workout-service", () => ({
  publishCompletedWorkoutToFeed: jest.fn(),
}));

const defaultUser = {
  uid: "123",
  username: "djcade32",
  goal: "BUILD MUSCLE",
  metrics: undefined,
  displayName: "Norman",
  avatarUrl: undefined,
  homeTimezone: "America/New_York",
  officialStartWeekId: "2026-05-18",
  weeklyTargetDays: 5,
  isPracticeWeek: false,
} as const;

describe("workoutComplete", () => {
  test("preserves superset grouping in the session breakdown", () => {
    useUserStore.setState({ user: defaultUser as any });
    const draft = makeActiveWorkoutDraft();
    draft.exercises = draft.exercises.map((exercise) => ({ ...exercise, supersetId: "pair" }));
    useWorkoutStore.setState({ activeWorkoutDraft: draft, completeWorkoutResponse: makeCompleteWorkoutResponse() as any });
    const view = render(<WorkoutComplete />);
    expect(view.getByText("SUPERSET A")).toBeTruthy();
    expect(view.getByText("1 round")).toBeTruthy();
    expect(view.getByText("A1")).toBeTruthy();
    expect(view.getByText("A2")).toBeTruthy();
    expect(view.getAllByText("1 set")).toHaveLength(2);
  });
  test("queues a review opportunity only for a saved workout belonging to this user", () => {
    useAppReviewStore.setState({ pending: null, lastQueuedSessionByUid: {} });
    useUserStore.setState({ user: defaultUser as any });
    const response = makeCompleteWorkoutResponse();
    const draft = makeActiveWorkoutDraft();
    useWorkoutStore.setState({ completeWorkoutResponse: response as any, activeWorkoutDraft: {
      ...draft, uid: defaultUser.uid, sessionId: response.sessionId, status: "active",
    } as any });
    const view = render(<WorkoutComplete />);
    expect((WorkoutMilestoneAnnouncements as jest.Mock).mock.calls[0][0]).toEqual({
      uid: defaultUser.uid,
      sessionId: response.sessionId,
    });
    expect(useAppReviewStore.getState().pending).toBeNull();
    act(() => useWorkoutStore.setState({ activeWorkoutDraft: {
      ...draft, uid: defaultUser.uid, sessionId: response.sessionId, status: "finishing",
    } as any }));
    expect(useAppReviewStore.getState().pending).toEqual({ uid: defaultUser.uid, sessionId: response.sessionId });
    act(() => useAppReviewStore.getState().clear({ uid: defaultUser.uid, sessionId: response.sessionId }));
    view.rerender(<WorkoutComplete />);
    expect(useAppReviewStore.getState().pending).toBeNull();
  });
  test.each(["saved", "failed", "pending"] as const)("shows Apple Health %s status and retry without publishing", (status) => {
    const response = makeCompleteWorkoutResponse();
    useUserStore.setState({ user: defaultUser as any });
    useWorkoutStore.setState({ completeWorkoutResponse: response as any });
    useAppleHealthExportStore.setState({ jobs: {
      [appleHealthExportKey(defaultUser.uid, response.sessionId)]: {
        uid: defaultUser.uid, sessionId: response.sessionId, status, message: "Health export failed",
        workout: { syncIdentifier: "s1", activityType: "other", startedAtMs: 1000, completedAtMs: 61000, durationSeconds: 60 },
      },
    } });
    const view = render(<WorkoutComplete />);
    if (status === "saved") expect(view.getByText("Saved to Apple Health")).toBeTruthy();
    if (status === "pending") expect(view.getByText("Saving to Apple Health...")).toBeTruthy();
    if (status === "failed") {
      fireEvent.press(view.getByLabelText("Retry Apple Health export"));
      expect(retryAppleHealthExport).toHaveBeenCalledWith(defaultUser.uid, response.sessionId);
      expect(publishCompletedWorkoutToFeed).not.toHaveBeenCalled();
    }
  });
  test("shows Health Connect status on Android", () => {
    jest.replaceProperty(Platform, "OS", "android");
    const response = makeCompleteWorkoutResponse();
    useUserStore.setState({ user: defaultUser as any });
    useWorkoutStore.setState({ completeWorkoutResponse: response as any });
    useAppleHealthExportStore.setState({ jobs: {
      [appleHealthExportKey(defaultUser.uid, response.sessionId)]: {
        uid: defaultUser.uid, sessionId: response.sessionId, status: "saved",
        workout: { syncIdentifier: "s1", activityType: "other", startedAtMs: 1000, completedAtMs: 61000, durationSeconds: 60 },
      },
    } });
    const view = render(<WorkoutComplete />);
    expect(view.getByText("Saved to Health Connect")).toBeTruthy();
  });

  beforeEach(() => {
    resetWorkoutStore();
    useAppleHealthExportStore.setState({ jobs: {} });
    jest.clearAllMocks();
    jest.replaceProperty(Platform, "OS", "ios");
    (ImagePicker.requestCameraPermissionsAsync as jest.Mock).mockResolvedValue({ granted: true });
    (ImagePicker.launchCameraAsync as jest.Mock).mockResolvedValue({ canceled: false, assets: [{ uri: "file:///workout-photo.jpg" }] });
    jest.spyOn(Share, "share").mockResolvedValue({ action: Share.sharedAction });
    useUserStore.setState({ user: null });
    (useQuery as jest.Mock).mockReturnValue({
      data: null,
      isLoading: false,
      error: null,
    });
    (publishCompletedWorkoutToFeed as jest.Mock).mockResolvedValue({ feedStatus: "published" });
  });

  it("redirects if completeWorkoutResponse is missing", () => {
    render(<WorkoutComplete />);
    expect(mockRedirect).toHaveBeenCalledWith(
      expect.objectContaining({
        href: "/(protected)/(tabs)/(workout)/log",
      }),
    );
  });

  it("shows the pledges this workout counted toward", () => {
    (useQuery as jest.Mock).mockImplementation(({ queryFn }) => ({
      data: queryFn === getWorkoutPledges
        ? [{ crewName: "The Iron Crew", pledge: {
            pledgeId: "p1", exercises: [{ exerciseId: "back-squat", name: "Back Squat" }],
            timesPerWeek: 3, daysThisWeek: 2, weekNumber: 2, weeks: 4,
          } }]
        : null,
    }));
    const response = makeCompleteWorkoutResponse();
    useUserStore.setState({ user: defaultUser as any });
    useWorkoutStore.setState({ completeWorkoutResponse: response as any, activeWorkoutDraft: makeActiveWorkoutDraft() as any });
    const { getByText } = render(<WorkoutComplete />);
    expect(getByText("PLEDGE PROGRESS")).toBeTruthy();
    expect(getByText("The Iron Crew")).toBeTruthy();
    expect(useQuery).toHaveBeenCalledWith(expect.objectContaining({
      queryFn: getWorkoutPledges, params: { sessionId: response.sessionId },
    }));
  });

  it("renders summary info when completeWorkoutResponse exists", () => {
    useWorkoutStore.setState({
      duration: 3671,
      completeWorkoutResponse: makeCompleteWorkoutResponse() as any,
      activeWorkoutDraft: makeActiveWorkoutDraft() as any,
    });

    useUserStore.setState({
      user: defaultUser as any,
    });

    const { getByText } = render(<WorkoutComplete />);

    expect(getByText("Workout Complete")).toBeTruthy();
    expect(getByText("01:01:11")).toBeTruthy();
    expect(getByText("82")).toBeTruthy();
    expect(getByText("3")).toBeTruthy();
    expect(getByText("Bench Press")).toBeTruthy();
    expect(getByText("Pull Ups")).toBeTruthy();
    expect(getByText("Keep showing up.")).toBeTruthy();
  });

  it("celebrates the PRs the workout set", () => {
    useWorkoutStore.setState({
      completeWorkoutResponse: {
        ...makeCompleteWorkoutResponse(),
        newRecords: [
          {
            exerciseId: "bench-press",
            name: "Bench Press",
            recordType: "maxWeight",
            record: { score: 225 * 0.45359237, set: { id: "s1", weight: 225, reps: 5 }, units: "lbs" },
          },
        ],
      } as any,
      activeWorkoutDraft: makeActiveWorkoutDraft() as any,
    });
    useUserStore.setState({ user: defaultUser as any });

    const { getByText } = render(<WorkoutComplete />);

    expect(getByText("NEW PERSONAL RECORDS")).toBeTruthy();
    expect(getByText("MAX WEIGHT")).toBeTruthy();
    expect(getByText("225 lbs")).toBeTruthy();
  });

  it("shows negative consistency copy when mode score drops", () => {
    useWorkoutStore.setState({
      duration: 3671,
      completeWorkoutResponse: {
        ...makeCompleteWorkoutResponse(),
        modeScoreDifference: -2,
      } as any,
      activeWorkoutDraft: makeActiveWorkoutDraft() as any,
    });

    useUserStore.setState({ user: defaultUser as any });

    const { getByText } = render(<WorkoutComplete />);
    expect(getByText("Stay consistent.")).toBeTruthy();
  });

  it("clears workout and redirects when SHARE TO FEED is pressed", async () => {
    const clearWorkoutSpy = jest.spyOn(useWorkoutStore.getState(), "clearWorkout");

    useWorkoutStore.setState({
      duration: 3671,
      completeWorkoutResponse: makeCompleteWorkoutResponse() as any,
      activeWorkoutDraft: makeActiveWorkoutDraft() as any,
    });

    useUserStore.setState({ user: defaultUser as any });

    const { getByText } = render(<WorkoutComplete />);
    fireEvent.press(getByText("SHARE TO FEED"));

    await waitFor(() => {
      expect(publishCompletedWorkoutToFeed).toHaveBeenCalledWith("session-1", null, null);
      expect(clearWorkoutSpy).toHaveBeenCalled();
      expect(mockReplace).toHaveBeenCalledWith("/(protected)/(tabs)/(feed)/feed");
    });
  });

  const shareAsText = (view: ReturnType<typeof render>) => {
    fireEvent.press(view.getByLabelText("Share workout"));
    fireEvent.press(view.getByText("SHARE AS TEXT"));
  };
  const prepareSharing = () => {
    useWorkoutStore.setState({ duration: 2700, completeWorkoutResponse: makeCompleteWorkoutResponse() as any, activeWorkoutDraft: { ...makeActiveWorkoutDraft(), name: "Upper Body" } as any });
    useUserStore.setState({ user: defaultUser as any });
    // The share sheet checks for Instagram. Here the check never finishes, so the Story button
    // stays hidden and no update lands after a test ends.
    jest.spyOn(Linking, "canOpenURL").mockReturnValue(new Promise(() => {}));
  };
  it.each([Share.sharedAction, Share.dismissedAction])("keeps workout and feed unpublished after share result %s", async (action) => {
    prepareSharing();
    const draft = useWorkoutStore.getState().activeWorkoutDraft;
    (Share.share as jest.Mock).mockResolvedValue({ action });
    const view = render(<WorkoutComplete />);
    shareAsText(view);
    await waitFor(() => expect(Share.share).toHaveBeenCalledWith({ message: expect.stringContaining("Check out my workout!") }, expect.any(Object)));
    await waitFor(() => expect(view.getByText("SHARE AS TEXT")).toBeTruthy());
    expect((Share.share as jest.Mock).mock.calls[0][0].message).toContain("Upper Body\n45 min");
    expect((Share.share as jest.Mock).mock.calls[0][0].message).toContain("https://links.getbuiltmode.com/workout/session-1");
    expect(useWorkoutStore.getState().activeWorkoutDraft).toEqual(draft);
    expect(publishCompletedWorkoutToFeed).not.toHaveBeenCalled();
    expect(mockReplace).not.toHaveBeenCalled();
    fireEvent.press(view.getByText("SHARE TO FEED"));
    await waitFor(() => expect(publishCompletedWorkoutToFeed).toHaveBeenCalledWith("session-1", null, null));
  });
  it("shows sharing errors without losing the completed workout", async () => {
    prepareSharing();
    (Share.share as jest.Mock).mockRejectedValue(new Error("Unavailable"));
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    const view = render(<WorkoutComplete />);
    shareAsText(view);
    await waitFor(() => expect(alert).toHaveBeenCalledWith("Unable to share workout", expect.any(String)));
    expect(useWorkoutStore.getState().activeWorkoutDraft).not.toBeNull();
    expect(publishCompletedWorkoutToFeed).not.toHaveBeenCalled();
    alert.mockRestore();
  });
  it("prevents duplicate sharing and publishing while the share sheet is open", async () => {
    prepareSharing();
    let resolve!: (value: { action: string }) => void;
    (Share.share as jest.Mock).mockReturnValue(new Promise((done) => { resolve = done; }));
    const view = render(<WorkoutComplete />);
    fireEvent.press(view.getByLabelText("Share workout"));
    fireEvent.press(view.getByLabelText("Share workout"));
    fireEvent.press(view.getByText("SHARE AS TEXT"));
    fireEvent.press(view.getByText("SHARE AS TEXT"));
    fireEvent.press(view.getByText("SHARE TO FEED"));
    expect(Share.share).toHaveBeenCalledTimes(1);
    expect(publishCompletedWorkoutToFeed).not.toHaveBeenCalled();
    await act(async () => resolve({ action: Share.dismissedAction }));
  });
  it("does not share a missing or mismatched workout draft", () => {
    prepareSharing();
    useWorkoutStore.setState({ activeWorkoutDraft: null });
    const view = render(<WorkoutComplete />);
    fireEvent.press(view.getByLabelText("Share workout"));
    expect(Share.share).not.toHaveBeenCalled();
  });

  it("includes the local workout photo with the message on iOS and retains it after canceling", async () => {
    prepareSharing();
    (Share.share as jest.Mock).mockResolvedValue({ action: Share.dismissedAction });
    const view = render(<WorkoutComplete />);
    fireEvent.press(view.getByText("TAKE PHOTO"));
    await waitFor(() => expect(view.getByText("RETAKE")).toBeTruthy());
    shareAsText(view);
    await waitFor(() => expect(Share.share).toHaveBeenCalledWith({
      message: expect.stringContaining("Check out my workout!"),
      url: "file:///workout-photo.jpg",
    }, expect.any(Object)));
    await waitFor(() => expect(view.getByText("SHARE AS TEXT")).toBeTruthy());
    expect(view.getByText("REMOVE")).toBeTruthy();
    expect(publishCompletedWorkoutToFeed).not.toHaveBeenCalled();
    expect(mockReplace).not.toHaveBeenCalled();
    expect(useWorkoutStore.getState().activeWorkoutDraft).not.toBeNull();
  });
  it("returns to text-only sharing when the user removes the photo", async () => {
    prepareSharing();
    const view = render(<WorkoutComplete />);
    fireEvent.press(view.getByText("TAKE PHOTO"));
    await waitFor(() => expect(view.getByText("REMOVE")).toBeTruthy());
    fireEvent.press(view.getByText("REMOVE"));
    shareAsText(view);
    await waitFor(() => expect(Share.share).toHaveBeenCalledWith({ message: expect.any(String) }, expect.any(Object)));
  });
  it("keeps Android sharing text-only even when a workout photo exists", async () => {
    jest.replaceProperty(Platform, "OS", "android");
    prepareSharing();
    const view = render(<WorkoutComplete />);
    fireEvent.press(view.getByText("TAKE PHOTO"));
    await waitFor(() => expect(view.getByText("RETAKE")).toBeTruthy());
    shareAsText(view);
    await waitFor(() => expect(Share.share).toHaveBeenCalledWith({ message: expect.any(String) }, expect.any(Object)));
  });

  it("shares the workout image as a 1080 x 1350 PNG once the logo has loaded", async () => {
    prepareSharing();
    const view = render(<WorkoutComplete />);
    fireEvent.press(view.getByLabelText("Share workout"));
    // The workout, muscle and see-through cards all show the title.
    expect(view.getAllByText("UPPER BODY")).toHaveLength(3);
    expect(view.getByRole("button", { name: "SHARE IMAGE", disabled: true })).toBeTruthy();
    fireEvent(view.getAllByLabelText("BuiltMode")[0], "load");
    fireEvent.press(view.getByText("SHARE IMAGE"));
    await waitFor(() => expect(Share.share).toHaveBeenCalledWith({
      message: expect.stringContaining("https://links.getbuiltmode.com/workout/session-1"),
      url: "file:///workout-card.png",
    }, expect.any(Object)));
    expect(AndroidShare.open).not.toHaveBeenCalled();
    const options = (captureRef as jest.Mock).mock.calls[0][1];
    expect(options).toEqual(expect.objectContaining({ format: "png", result: "tmpfile" }));
    expect(options.width * PixelRatio.get()).toBeCloseTo(1080);
    expect(options.height * PixelRatio.get()).toBeCloseTo(1350);
    await waitFor(() => expect(releaseCapture).toHaveBeenCalledWith("file:///workout-card.png"));
    expect(publishCompletedWorkoutToFeed).not.toHaveBeenCalled();
  });
  describe("with a workout photo", () => {
    const openWithPhoto = async () => {
      prepareSharing();
      const view = render(<WorkoutComplete />);
      fireEvent.press(view.getByText("TAKE PHOTO"));
      await waitFor(() => expect(view.getByText("RETAKE")).toBeTruthy());
      fireEvent.press(view.getByLabelText("Share workout"));
      return view;
    };
    const swipeTo = (view: ReturnType<typeof render>, x: number) =>
      fireEvent.scroll(view.getByTestId("share-previews"), { nativeEvent: { contentOffset: { x, y: 0 } } });
    // Pages: workout graphic, muscles, photo, see-through card.
    const PHOTO_PAGE_X = 750;
    // The photo is the captured card's first child; the graphic has none there.
    const capturedPhoto = () => (captureRef as jest.Mock).mock.calls[0][0].current.props.children[0];

    it("shares the graphic until the user swipes", async () => {
      const view = await openWithPhoto();
      fireEvent(view.getAllByLabelText("BuiltMode")[0], "load");
      fireEvent.press(view.getByText("SHARE IMAGE"));
      await waitFor(() => expect(Share.share).toHaveBeenCalled());
      expect(capturedPhoto()).toBeNull();
    });
    it("shares the photo version after swiping, once the photo has loaded", async () => {
      const view = await openWithPhoto();
      swipeTo(view, PHOTO_PAGE_X);
      fireEvent(view.getAllByLabelText("BuiltMode")[2], "load");
      expect(view.getByRole("button", { name: "SHARE IMAGE", disabled: true })).toBeTruthy();
      fireEvent(view.getByLabelText("Workout photo"), "load");
      fireEvent.press(view.getByText("SHARE IMAGE"));
      await waitFor(() => expect(Share.share).toHaveBeenCalledWith({
        message: expect.stringContaining("https://links.getbuiltmode.com/workout/session-1"),
        url: "file:///workout-card.png",
      }, expect.any(Object)));
      expect(capturedPhoto().props.source).toEqual({ uri: "file:///workout-photo.jpg" });
    });
    it("returns to the graphic when the user swipes back", async () => {
      const view = await openWithPhoto();
      fireEvent(view.getAllByLabelText("BuiltMode")[0], "load");
      swipeTo(view, PHOTO_PAGE_X);
      expect(view.getByRole("button", { name: "SHARE IMAGE", disabled: true })).toBeTruthy();
      swipeTo(view, 0);
      expect(view.getByRole("button", { name: "SHARE IMAGE", disabled: false })).toBeTruthy();
    });
  });
  describe("when the weekly target is reached", () => {
    const reachTarget = (isPracticeWeek = false) => {
      prepareSharing();
      useUserStore.setState({ user: { ...defaultUser, isPracticeWeek } as any });
      useWorkoutStore.setState({ completeWorkoutResponse: {
        ...makeCompleteWorkoutResponse(), activeDaysThisWeek: 4, streakWeeks: 6, weekId: "2026-12-07",
      } as any });
      return render(<WorkoutComplete />);
    };

    it("opens on the target graphic, followed by the workout", async () => {
      const view = reachTarget();
      fireEvent.press(view.getByLabelText("Share workout"));
      expect(view.getByText("SAID 4. DID 4.")).toBeTruthy();
      // The target card and the see-through card both show the streak.
      expect(view.getAllByText("6-WEEK STREAK")).toHaveLength(2);
      expect(view.getAllByLabelText(/preview:/).map((preview) => preview.props.accessibilityLabel)).toEqual([
        "Weekly target image preview: Upper Body",
        "Workout image preview: Upper Body",
        "Muscles trained image preview: Upper Body",
        "See-through workout image preview: Upper Body",
      ]);
      fireEvent(view.getAllByLabelText("BuiltMode")[0], "load");
      fireEvent.press(view.getByText("SHARE IMAGE"));
      await waitFor(() => expect(Share.share).toHaveBeenCalledWith({
        message: expect.stringContaining("https://links.getbuiltmode.com/workout/session-1"),
        url: "file:///workout-card.png",
      }, expect.any(Object)));
    });
    it("offers all five images when there is also a photo", async () => {
      const view = reachTarget();
      fireEvent.press(view.getByText("TAKE PHOTO"));
      await waitFor(() => expect(view.getByText("RETAKE")).toBeTruthy());
      fireEvent.press(view.getByLabelText("Share workout"));
      expect(view.getAllByLabelText(/preview:/)).toHaveLength(5);
      // Only the see-through card is ready, so sharing is enabled only on the last page.
      fireEvent(view.getAllByLabelText("BuiltMode")[4], "load");
      expect(view.getByRole("button", { name: "SHARE IMAGE", disabled: true })).toBeTruthy();
      // Far past the end, as when iOS bounces.
      fireEvent.scroll(view.getByTestId("share-previews"), { nativeEvent: { contentOffset: { x: 5000, y: 0 } } });
      expect(view.getByRole("button", { name: "SHARE IMAGE", disabled: false })).toBeTruthy();
    });
    it("is left out in a practice week", () => {
      const view = reachTarget(true);
      fireEvent.press(view.getByLabelText("Share workout"));
      expect(view.queryByText("SAID 4. DID 4.")).toBeNull();
      expect(view.queryByLabelText(/Weekly target image preview/)).toBeNull();
    });
  });
  it("counts a custom exercise's muscles on the share card", () => {
    prepareSharing();
    const id = "a".repeat(64);
    mockCustomExercises.mockReturnValue([{ id, name: "Landmine Row", type: "strength", metricType: "weight_reps", mainMuscles: ["back"] }]);
    const draft = useWorkoutStore.getState().activeWorkoutDraft!;
    const [exercise] = draft.exercises;
    useWorkoutStore.setState({ activeWorkoutDraft: { ...draft, exercises: [{ ...exercise, name: "Landmine Row", exerciseId: `custom:${id}` }] } });
    const view = render(<WorkoutComplete />);
    fireEvent.press(view.getByLabelText("Share workout"));
    expect(view.getByText("Back")).toBeTruthy();
    mockCustomExercises.mockReturnValue([]);
  });
  it("offers the workout, muscle and see-through images when there is no photo", () => {
    prepareSharing();
    const view = render(<WorkoutComplete />);
    fireEvent.press(view.getByLabelText("Share workout"));
    expect(view.getAllByLabelText(/preview:/).map((preview) => preview.props.accessibilityLabel)).toEqual([
      "Workout image preview: Upper Body",
      "Muscles trained image preview: Upper Body",
      "See-through workout image preview: Upper Body",
    ]);
  });
  it("shares the image and link together on Android", async () => {
    jest.replaceProperty(Platform, "OS", "android");
    prepareSharing();
    (captureRef as jest.Mock).mockResolvedValueOnce("data:image/png;base64,AAAA");
    const view = render(<WorkoutComplete />);
    fireEvent.press(view.getByLabelText("Share workout"));
    fireEvent(view.getAllByLabelText("BuiltMode")[0], "load");
    fireEvent.press(view.getByText("SHARE IMAGE"));
    await waitFor(() => expect(captureRef).toHaveBeenCalledWith(expect.anything(),
      expect.objectContaining({ width: 1080, height: 1350, result: "data-uri" })));
    await waitFor(() => expect(AndroidShare.open).toHaveBeenCalledWith(expect.objectContaining({
      message: expect.stringContaining("https://links.getbuiltmode.com/workout/session-1"),
      url: "data:image/png;base64,AAAA",
      useInternalStorage: true,
    })));
    expect(Share.share).not.toHaveBeenCalled();
  });
  it("shows an error when the image can't be created", async () => {
    prepareSharing();
    (captureRef as jest.Mock).mockRejectedValueOnce(new Error("capture failed"));
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    const view = render(<WorkoutComplete />);
    fireEvent.press(view.getByLabelText("Share workout"));
    fireEvent(view.getAllByLabelText("BuiltMode")[0], "load");
    fireEvent.press(view.getByText("SHARE IMAGE"));
    await waitFor(() => expect(alert).toHaveBeenCalledWith("Unable to share image", expect.any(String)));
    expect(Share.share).not.toHaveBeenCalled();
    expect(useWorkoutStore.getState().activeWorkoutDraft).not.toBeNull();
    alert.mockRestore();
  });
});
