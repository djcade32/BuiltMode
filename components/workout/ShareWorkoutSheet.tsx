import { useRef, useState, type RefObject } from "react";
import {
  Alert,
  findNodeHandle,
  Modal,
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
import AndroidShare from "react-native-share";
import { captureRef, releaseCapture } from "react-native-view-shot";
import { ThemedText } from "@/components/themed-text";
import ThemedButton from "@/components/ui/ThemedButton";
import TargetShareCard from "@/components/workout/TargetShareCard";
import WorkoutShareCard, { SHARE_CARD_HEIGHT, SHARE_CARD_RADIUS, SHARE_CARD_WIDTH } from "@/components/workout/WorkoutShareCard";
import { Colors, Typography } from "@/constants/theme";
import type { WorkoutShareCardData } from "@/lib/utils/buildWorkoutShareCard";

/** Exported image size: 4:5 portrait, the largest size feeds and messages show uncropped. */
const IMAGE_WIDTH = 1080;
const IMAGE_HEIGHT = 1350;

/** Space between previews when there is more than one. */
const PREVIEW_GAP = 12;

type CardKind = "target" | "workout" | "photo";

const PREVIEW_LABELS: Record<CardKind, string> = {
  target: "Weekly target image preview",
  workout: "Workout image preview",
  photo: "Workout photo preview",
};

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
 * pixels. Both end up as a 1080 × 1350 image.
 */
const captureSize = () => {
  const scale = Platform.OS === "ios" ? PixelRatio.get() : 1;
  return { width: IMAGE_WIDTH / scale, height: IMAGE_HEIGHT / scale };
};

/**
 * Opens the system share sheet with the image and its link together. Some apps, such as
 * Instagram, keep only the image.
 */
async function shareImageWithLink(card: RefObject<View | null>, link: string, anchorView: View | null) {
  const message = `Check out this workout I just completed! 💪\nTry it in BuiltMode: ${link}`;

  if (Platform.OS === "ios") {
    const uri = await captureRef(card, { format: "png", quality: 1, result: "tmpfile", ...captureSize() });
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
  const url = await captureRef(card, { format: "png", quality: 1, result: "data-uri", ...captureSize() });
  await AndroidShare.open({
    message,
    url,
    type: "image/png",
    filename: "builtmode-workout",
    useInternalStorage: true,
    title: "Share workout",
    failOnCancel: false,
  });
}

export default function ShareWorkoutSheet({ data, link, photoUri, onShareText, onClose }: Props) {
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const cardRefs: Record<CardKind, RefObject<View | null>> = {
    target: useRef<View>(null),
    workout: useRef<View>(null),
    photo: useRef<View>(null),
  };
  const imageButtonRef = useRef<View>(null);
  const textButtonRef = useRef<View>(null);
  const busy = useRef(false);
  const [ready, setReady] = useState<Record<CardKind, boolean>>({ target: false, workout: false, photo: false });
  const [page, setPage] = useState(0);
  const [pending, setPending] = useState<"image" | "text" | null>(null);

  // In swipe order. Reaching the weekly target is the bigger news, so it goes first.
  const kinds: CardKind[] = [
    ...(data.target ? ["target" as const] : []),
    "workout",
    ...(photoUri ? ["photo" as const] : []),
  ];
  const selected = kinds[page];
  const canSwipe = kinds.length > 1;

  // The card is drawn at a fixed size; on narrow phones the preview shrinks to fit.
  // With more than one it shrinks a little more, so the next preview shows at the edge.
  const previewScale = Math.min(1, (windowWidth - (canSwipe ? 80 : 40)) / SHARE_CARD_WIDTH);
  const previewWidth = SHARE_CARD_WIDTH * previewScale;
  const pageWidth = previewWidth + PREVIEW_GAP;

  const run = async (kind: "image" | "text", task: () => Promise<void>) => {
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
      await shareImageWithLink(cardRefs[selected], link, imageButtonRef.current);
    } catch {
      Alert.alert("Unable to share image", "We couldn’t create the workout image. Please try again.");
    }
  });

  const shareText = () => run("text", () => onShareText(textButtonRef.current));

  const handleClose = () => { if (!busy.current) onClose(); };

  const renderCard = (kind: CardKind) => {
    const onReady = () => setReady((current) => ({ ...current, [kind]: true }));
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
        height: SHARE_CARD_HEIGHT * previewScale,
        borderRadius: SHARE_CARD_RADIUS * previewScale,
      }]}
      accessible
      accessibilityRole="image"
      accessibilityLabel={`${PREVIEW_LABELS[kind]}: ${data.title}`}
    >
      <View style={{ transform: [{ scale: previewScale }], transformOrigin: "top left" }}>
        {renderCard(kind)}
      </View>
    </View>
  );

  return (
    <Modal transparent animationType="slide" presentationStyle="overFullScreen" visible onRequestClose={handleClose}>
      <View style={styles.root}>
        <Pressable style={styles.backdrop} onPress={handleClose} accessibilityLabel="Close share preview" />
        <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 28) }]}>
          <View style={styles.handle} />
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
                contentContainerStyle={{ gap: PREVIEW_GAP, paddingHorizontal: (windowWidth - previewWidth) / 2 }}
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
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: "flex-end" },
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: "rgba(0,0,0,0.6)" },
  sheet: {
    backgroundColor: Colors.background.primary,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingTop: 12,
    paddingHorizontal: 20,
    borderTopWidth: 1,
    borderColor: Colors.inputBorder,
  },
  handle: {
    width: 42, height: 4, borderRadius: 999, backgroundColor: Colors.inputBorder, alignSelf: "center", marginBottom: 16,
  },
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
