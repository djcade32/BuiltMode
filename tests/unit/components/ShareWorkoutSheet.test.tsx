import React from "react";
import { Alert, Linking } from "react-native";
import { fireEvent, render, waitFor } from "@testing-library/react-native";
import RNShare from "react-native-share";
import ShareWorkoutSheet from "@/components/workout/ShareWorkoutSheet";

jest.mock("react-native-share", () => ({
  __esModule: true,
  default: { open: jest.fn(), shareSingle: jest.fn(), isPackageInstalled: jest.fn() },
  Social: { InstagramStories: "instagramstories" },
}));
jest.mock("react-native-view-shot", () => ({
  captureRef: jest.fn(async () => "data:image/png;base64,card"),
  releaseCapture: jest.fn(),
}));
// The real card waits for its logo to load before it can be shared.
jest.mock("@/components/workout/WorkoutShareCard", () => {
  const React = require("react");
  const { View } = require("react-native");
  const Card = React.forwardRef(({ onReady }: any, ref: any) => {
    React.useEffect(() => onReady?.(), []); // eslint-disable-line react-hooks/exhaustive-deps
    return <View ref={ref} />;
  });
  Card.displayName = "WorkoutShareCard";
  return { __esModule: true, default: Card, SHARE_CARD_WIDTH: 320, SHARE_CARD_HEIGHT: 400, SHARE_CARD_RADIUS: 16 };
});
jest.mock("@/components/workout/StickerShareCard", () => {
  const React = require("react");
  const { View } = require("react-native");
  const Card = React.forwardRef(({ onReady }: any, ref: any) => {
    React.useEffect(() => onReady?.(), []); // eslint-disable-line react-hooks/exhaustive-deps
    return <View ref={ref} />;
  });
  Card.displayName = "StickerShareCard";
  return { __esModule: true, default: Card, STICKER_CARD_HEIGHT: 240 };
});

const data = { title: "Push Day", stats: [], rows: [], moreCount: 0 };

const renderSheet = (photoUri?: string) =>
  render(
    <ShareWorkoutSheet
      data={data}
      link="https://example.com/w/1"
      photoUri={photoUri}
      onShareText={jest.fn()}
      onClose={jest.fn()}
    />,
  );

/** Each preview is 320 wide plus a 12 gap in the test window, so page 1 starts at 332. */
const swipeToPage = (view: ReturnType<typeof renderSheet>, page: number) =>
  fireEvent.scroll(view.getByTestId("share-previews"), { nativeEvent: { contentOffset: { x: page * 332, y: 0 } } });

beforeEach(() => {
  jest.clearAllMocks();
});

test("hides the Instagram Story button when Instagram isn't installed", async () => {
  jest.spyOn(Linking, "canOpenURL").mockResolvedValue(false);
  const view = renderSheet();
  await waitFor(() => expect(Linking.canOpenURL).toHaveBeenCalledWith("instagram-stories://share"));
  expect(view.queryByText("SHARE TO INSTAGRAM STORY")).toBeNull();
});

test("sends the selected card to Instagram Stories with the Meta app ID", async () => {
  jest.spyOn(Linking, "canOpenURL").mockResolvedValue(true);
  const view = renderSheet();
  fireEvent.press(await view.findByText("SHARE TO INSTAGRAM STORY"));
  await waitFor(() => expect(RNShare.shareSingle).toHaveBeenCalledTimes(1));
  expect(RNShare.shareSingle).toHaveBeenCalledWith(
    expect.objectContaining({
      social: "instagramstories",
      appId: "1886259825903384",
      stickerImage: "data:image/png;base64,card",
    }),
  );
});

test("shows an alert when Instagram can't be opened", async () => {
  jest.spyOn(Linking, "canOpenURL").mockResolvedValue(true);
  jest.mocked(RNShare.shareSingle).mockRejectedValueOnce(new Error("failed"));
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  const view = renderSheet();
  fireEvent.press(await view.findByText("SHARE TO INSTAGRAM STORY"));
  await waitFor(() => expect(alert).toHaveBeenCalledWith("Unable to share to Instagram", expect.any(String)));
});

test("puts the see-through card last", async () => {
  jest.spyOn(Linking, "canOpenURL").mockResolvedValue(false);
  const view = renderSheet("file:///photo.jpg");
  await waitFor(() => expect(Linking.canOpenURL).toHaveBeenCalled());
  expect(view.getAllByLabelText(/preview:/).map((preview) => preview.props.accessibilityLabel)).toEqual([
    "Workout image preview: Push Day",
    "Workout photo preview: Push Day",
    "See-through workout image preview: Push Day",
  ]);
});

test("puts the see-through card over the workout photo in the Story", async () => {
  jest.spyOn(Linking, "canOpenURL").mockResolvedValue(true);
  const view = renderSheet("file:///photo.jpg");
  const button = await view.findByText("SHARE TO INSTAGRAM STORY");
  // Workout, photo, then the see-through card last.
  swipeToPage(view, 2);
  fireEvent.press(button);
  await waitFor(() => expect(RNShare.shareSingle).toHaveBeenCalledTimes(1));
  expect(RNShare.shareSingle).toHaveBeenCalledWith(expect.objectContaining({ backgroundImage: "file:///photo.jpg" }));
});

test("sends no background photo for the regular workout card", async () => {
  jest.spyOn(Linking, "canOpenURL").mockResolvedValue(true);
  const view = renderSheet("file:///photo.jpg");
  fireEvent.press(await view.findByText("SHARE TO INSTAGRAM STORY"));
  await waitFor(() => expect(RNShare.shareSingle).toHaveBeenCalledTimes(1));
  expect(RNShare.shareSingle).toHaveBeenCalledWith(expect.objectContaining({ backgroundImage: undefined }));
});
