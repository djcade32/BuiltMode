import { SHARE_CARD_WIDTH } from "@/components/workout/WorkoutShareCard";
import { META_APP_ID } from "@/constants/social";
import { Colors } from "@/constants/theme";
import type { RefObject } from "react";
import { findNodeHandle, Linking, PixelRatio, Platform, Share, type View } from "react-native";
import RNShare, { Social } from "react-native-share";
import { captureRef, releaseCapture } from "react-native-view-shot";

/** Exported image width. The cards are 4:5 portrait (1080 × 1350), the largest size feeds and messages show uncropped. */
const IMAGE_WIDTH = 1080;
/** Cards are drawn at 360 points wide and exported at 1080 pixels. */
const EXPORT_SCALE = IMAGE_WIDTH / SHARE_CARD_WIDTH;

/**
 * iOS sizes the capture in points and multiplies by the screen scale; Android sizes it in
 * pixels. Both end up 1080 pixels wide, e.g. a 1080 × 1350 image for the full cards.
 */
const captureSize = (height: number) => {
  const scale = Platform.OS === "ios" ? PixelRatio.get() : 1;
  return { width: IMAGE_WIDTH / scale, height: (height * EXPORT_SCALE) / scale };
};

type ShareImageOptions = {
  card: RefObject<View | null>;
  /** The card's height as drawn, in points. */
  height: number;
  message: string;
  /** The image's file name on Android, without an extension. */
  filename: string;
  /** The share sheet's title on Android. */
  title: string;
  /** The button to anchor the iPad popover on. */
  anchorView: View | null;
};

/**
 * Opens the system share sheet with the image and its message together. Some apps, such as
 * Instagram, keep only the image.
 */
export async function shareImage({ card, height, message, filename, title, anchorView }: ShareImageOptions) {
  if (Platform.OS === "ios") {
    const uri = await captureRef(card, { format: "png", quality: 1, result: "tmpfile", ...captureSize(height) });
    try {
      const anchor = findNodeHandle(anchorView);
      await Share.share({ message, url: uri }, anchor ? { anchor } : {});
    } finally {
      releaseCapture(uri);
    }
    return;
  }

  // React Native's Share can't attach an image on Android. The image is passed as data, so
  // react-native-share keeps its own copy for the other app to read after this returns.
  const url = await captureRef(card, { format: "png", quality: 1, result: "data-uri", ...captureSize(height) });
  await RNShare.open({ message, url, type: "image/png", filename, useInternalStorage: true, title, failOnCancel: false });
}

/** Checks whether the Instagram app is on the phone, so the Story button only shows when it can work. */
export async function isInstagramInstalled() {
  try {
    if (Platform.OS === "ios") return await Linking.canOpenURL("instagram-stories://share");
    const { isInstalled } = await RNShare.isPackageInstalled("com.instagram.android");
    return isInstalled;
  } catch {
    return false;
  }
}

/**
 * Opens Instagram's Story editor with the card as a sticker, over the photo when one is given and
 * otherwise on a dark background. The user can move or resize it before posting. The card is
 * passed as data on both platforms.
 */
export async function shareToInstagramStory(card: RefObject<View | null>, height: number, backgroundImage?: string) {
  const stickerImage = await captureRef(card, { format: "png", quality: 1, result: "data-uri", ...captureSize(height) });
  await RNShare.shareSingle({
    social: Social.InstagramStories,
    appId: META_APP_ID,
    stickerImage,
    backgroundImage,
    backgroundTopColor: Colors.background.secondary,
    backgroundBottomColor: Colors.background.primary,
    useInternalStorage: true,
  });
}
