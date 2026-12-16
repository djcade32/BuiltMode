import { FontAwesome } from "@expo/vector-icons";
import { BottomSheetScrollView } from "@gorhom/bottom-sheet";
import { useEffect, useRef, useState, type RefObject } from "react";
import {
  Alert,
  findNodeHandle,
  Linking,
  PixelRatio,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import RNShare, { Social } from "react-native-share";
import { captureRef, releaseCapture } from "react-native-view-shot";
import Svg, { Defs, Pattern, Rect } from "react-native-svg";
import { ThemedText } from "@/components/themed-text";
import AppBottomSheet, { AppBottomSheetRef } from "@/components/ui/AppBottomSheet";
import ThemedButton from "@/components/ui/ThemedButton";
import StickerShareCard, { STICKER_CARD_HEIGHT } from "@/components/workout/StickerShareCard";
import TargetShareCard from "@/components/workout/TargetShareCard";
import WorkoutShareCard, { SHARE_CARD_HEIGHT, SHARE_CARD_RADIUS, SHARE_CARD_WIDTH } from "@/components/workout/WorkoutShareCard";
import { META_APP_ID } from "@/constants/social";
import { Colors, Typography } from "@/constants/theme";
import type { WorkoutShareCardData } from "@/lib/utils/buildWorkoutShareCard";

/** Exported image width. The cards are 4:5 portrait (1080 × 1350), the largest size feeds and messages show uncropped. */
const IMAGE_WIDTH = 1080;
/** Cards are drawn at 360 points wide and exported at 1080 pixels. */
const EXPORT_SCALE = IMAGE_WIDTH / SHARE_CARD_WIDTH;

/** Space between previews when there is more than one. */
const PREVIEW_GAP = 12;

type CardKind = "target" | "workout" | "sticker" | "photo";

const PREVIEW_LABELS: Record<CardKind, string> = {
  target: "Weekly target image preview",
  workout: "Workout image preview",
  sticker: "See-through workout image preview",
  photo: "Workout photo preview",
};

/** The see-through card is shorter than the others, so it isn't shared with empty space. */
const cardHeight = (kind: CardKind) => (kind === "sticker" ? STICKER_CARD_HEIGHT : SHARE_CARD_HEIGHT);

type Props = {
  data: WorkoutShareCardData;
  /** Opens this workout in BuiltMode. Sent with the image. */
  link: string;
  /** Adds an image with the workout details over this photo. */
  photoUri?: string | null;
  /** The existing text share. Receives the button to anchor the iPad popover on. */
  onShareText: (anchor: View | null) => Promise<void>;
  onClose: () => void;
};

/**
 * iOS sizes the capture in points and multiplies by the screen scale; Android sizes it in
 * pixels. Both end up 1080 pixels wide, e.g. a 1080 × 1350 image for the full cards.
 */
const captureSize = (height: number) => {
  const scale = Platform.OS === "ios" ? PixelRatio.get() : 1;
  return { width: IMAGE_WIDTH / scale, height: (height * EXPORT_SCALE) / scale };
};

/**
 * Opens the system share sheet with the image and its link together. Some apps, such as
 * Instagram, keep only the image.
 */
async function shareImageWithLink(card: RefObject<View | null>, height: number, link: string, anchorView: View | null) {
  const message = `Check out this workout I just completed! 💪\nTry it in BuiltMode: ${link}`;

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
  await RNShare.open({
    message,
    url,
    type: "image/png",
    filename: "builtmode-workout",
    useInternalStorage: true,
    title: "Share workout",
    failOnCancel: false,
  });
}

/** Checks whether the Instagram app is on the phone, so the Story button only shows when it can work. */
async function isInstagramInstalled() {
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
async function shareToInstagramStory(card: RefObject<View | null>, height: number, backgroundImage?: string) {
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

/** The usual "this is see-through" pattern, behind the see-through card's preview. */
const Checkerboard = () => (
  <Svg style={StyleSheet.absoluteFill}>
    <Defs>
      <Pattern id="checks" width={24} height={24} patternUnits="userSpaceOnUse">
        <Rect width={24} height={24} fill="#3A3F47" />
        <Rect width={12} height={12} fill="#4B515A" />
        <Rect x={12} y={12} width={12} height={12} fill="#4B515A" />
      </Pattern>
    </Defs>
    <Rect width="100%" height="100%" fill="url(#checks)" />
  </Svg>
);

export default function ShareWorkoutSheet({ data, link, photoUri, onShareText, onClose }: Props) {
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const cardRefs: Record<CardKind, RefObject<View | null>> = {
    target: useRef<View>(null),
    workout: useRef<View>(null),
    sticker: useRef<View>(null),
    photo: useRef<View>(null),
  };
  const imageButtonRef = useRef<View>(null);
  const textButtonRef = useRef<View>(null);
  const busy = useRef(false);
  const sheetRef = useRef<AppBottomSheetRef>(null);
  const [ready, setReady] = useState<Record<CardKind, boolean>>({
    target: false,
    workout: false,
    sticker: false,
    photo: false,
  });
  const [page, setPage] = useState(0);
  const [pending, setPending] = useState<"image" | "story" | "text" | null>(null);
  const [canShareToStory, setCanShareToStory] = useState(false);

  useEffect(() => {
    let mounted = true;
    void isInstagramInstalled().then((installed) => {
      if (mounted) setCanShareToStory(installed);
    });
    return () => {
      mounted = false;
    };
  }, []);

  // In swipe order. Reaching the weekly target is the bigger news, so it goes first.
  const kinds: CardKind[] = [
    ...(data.target ? ["target" as const] : []),
    "workout",
    ...(photoUri ? ["photo" as const] : []),
    // Always last: it's the one to place over another picture, not a finished image.
    "sticker",
  ];
  const selected = kinds[page];
  const canSwipe = kinds.length > 1;

  // The card is drawn at a fixed size; on narrow phones the preview shrinks to fit.
  // With more than one it shrinks a little more, so the next preview shows at the edge.
  const previewScale = Math.min(1, (windowWidth - (canSwipe ? 80 : 40)) / SHARE_CARD_WIDTH);
  const previewWidth = SHARE_CARD_WIDTH * previewScale;
  const pageWidth = previewWidth + PREVIEW_GAP;

  const run = async (kind: "image" | "story" | "text", task: () => Promise<void>) => {
    if (busy.current) return;
    busy.current = true;
    setPending(kind);
    try {
      await task();
    } finally {
      busy.current = false;
      setPending(null);
    }
  };

  const shareImage = () => run("image", async () => {
    try {
      await shareImageWithLink(cardRefs[selected], cardHeight(selected), link, imageButtonRef.current);
    } catch {
      Alert.alert("Unable to share image", "We couldn’t create the workout image. Please try again.");
    }
  });

  const shareStory = () => run("story", async () => {
    try {
      // With a workout photo, the see-through card goes over it as the Story's background.
      const background = selected === "sticker" && photoUri ? photoUri : undefined;
      await shareToInstagramStory(cardRefs[selected], cardHeight(selected), background);
    } catch {
      Alert.alert("Unable to share to Instagram", "We couldn’t open Instagram. Try Share Image instead.");
    }
  });

  const shareText = () => run("text", () => onShareText(textButtonRef.current));

  const handleClose = () => { if (!busy.current) sheetRef.current?.dismiss(); };

  const renderCard = (kind: CardKind) => {
    const onReady = () => setReady((current) => ({ ...current, [kind]: true }));
    if (kind === "sticker") {
      return <StickerShareCard ref={cardRefs.sticker} data={data} onReady={onReady} />;
    }
    if (kind === "target" && data.target) {
      return <TargetShareCard ref={cardRefs.target} target={data.target} handle={data.handle} onReady={onReady} />;
    }
    return (
      <WorkoutShareCard
        ref={cardRefs[kind]}
        data={data}
        photoUri={kind === "photo" && photoUri ? photoUri : undefined}
        onReady={onReady}
      />
    );
  };

  const renderPreview = (kind: CardKind) => (
    <View
      key={kind}
      style={[styles.preview, {
        width: previewWidth,
        height: cardHeight(kind) * previewScale,
        borderRadius: SHARE_CARD_RADIUS * previewScale,
      }]}
      accessible
      accessibilityRole="image"
      accessibilityLabel={`${PREVIEW_LABELS[kind]}: ${data.title}`}
    >
      {kind === "sticker" ? <Checkerboard /> : null}
      <View style={{ transform: [{ scale: previewScale }], transformOrigin: "top left" }}>
        {renderCard(kind)}
      </View>
    </View>
  );

  return (
    // The sheet can't be closed while an image or text share is being prepared. Swiping
    // through the previews would nudge the sheet, so only the handle swipes it down.
    <AppBottomSheet ref={sheetRef} onClose={onClose} dismissible={!pending} swipeFromHandleOnly>
      {/* Scrolls only on small phones, where the preview and buttons don't fit. */}
      <BottomSheetScrollView contentContainerStyle={[styles.container, { paddingBottom: Math.max(insets.bottom, 28) }]}
        showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <ThemedText style={styles.title}>Share Workout</ThemedText>
          <Pressable onPress={handleClose} disabled={!!pending} accessibilityRole="button" hitSlop={12}>
            <ThemedText style={styles.closeText}>CLOSE</ThemedText>
          </Pressable>
        </View>

        {canSwipe ? (
          <>
            <ScrollView
              testID="share-previews"
              horizontal
              style={styles.carousel}
              // Equal side padding centers each preview when scrolling stops.
              contentContainerStyle={{
                gap: PREVIEW_GAP,
                paddingHorizontal: (windowWidth - previewWidth) / 2,
                alignItems: "center",
              }}
              snapToInterval={pageWidth}
              decelerationRate="fast"
              showsHorizontalScrollIndicator={false}
              scrollEnabled={!pending}
              scrollEventThrottle={16}
              onScroll={({ nativeEvent }) => {
                // iOS scrolls past the ends when it bounces, so keep the page in range.
                const nearest = Math.round(nativeEvent.contentOffset.x / pageWidth);
                setPage(Math.max(0, Math.min(nearest, kinds.length - 1)));
              }}
            >
              {kinds.map(renderPreview)}
            </ScrollView>
            <View style={styles.dots}>
              {kinds.map((kind) => (
                <View key={kind} style={[styles.dot, kind === selected && styles.dotSelected]} />
              ))}
            </View>
          </>
        ) : renderPreview("workout")}

        <View style={styles.actions}>
          <View ref={imageButtonRef} collapsable={false}>
            <ThemedButton
              title="SHARE IMAGE"
              onPress={() => void shareImage()}
              disabled={!ready[selected] || !!pending}
              isLoading={pending === "image"}
            />
          </View>
          {canShareToStory && (
            <ThemedButton
              title="SHARE TO INSTAGRAM STORY"
              preIcon={{ familyIcon: FontAwesome, name: "instagram", size: 18, color: Colors.accent.primary }}
              onPress={() => void shareStory()}
              disabled={!ready[selected] || !!pending}
              isLoading={pending === "story"}
              style={styles.secondaryButton}
              textStyle={{ color: Colors.accent.primary }}
            />
          )}
          <View ref={textButtonRef} collapsable={false}>
            <ThemedButton
              title="SHARE AS TEXT"
              onPress={() => void shareText()}
              disabled={!!pending}
              isLoading={pending === "text"}
              style={styles.secondaryButton}
              textStyle={{ color: Colors.accent.primary }}
            />
          </View>
        </View>
      </BottomSheetScrollView>
    </AppBottomSheet>
  );
}

const styles = StyleSheet.create({
  container: { paddingTop: 6, paddingHorizontal: 20 },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 16 },
  title: { fontSize: 20, lineHeight: 26, fontFamily: Typography.family.primary.bold, color: Colors.text.primary },
  closeText: { color: Colors.accent.primary, fontSize: Typography.size.xs },
  preview: {
    alignSelf: "center", overflow: "hidden", borderWidth: 1, borderColor: Colors.inputBorder,
  },
  carousel: { flexGrow: 0, marginHorizontal: -20 },
  dots: { flexDirection: "row", justifyContent: "center", gap: 6, marginTop: 14 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: Colors.inputBorder },
  dotSelected: { width: 18, backgroundColor: Colors.accent.primary },
  actions: { gap: 12, paddingTop: 20 },
  secondaryButton: { backgroundColor: Colors.background.secondary, borderWidth: 1, borderColor: Colors.inputBorder },
});
