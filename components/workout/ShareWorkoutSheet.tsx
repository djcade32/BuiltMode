import { useRef, useState } from "react";
import { Alert, Modal, PixelRatio, Platform, Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Sharing from "expo-sharing";
import { captureRef, releaseCapture } from "react-native-view-shot";
import { ThemedText } from "@/components/themed-text";
import ThemedButton from "@/components/ui/ThemedButton";
import WorkoutShareCard, { SHARE_CARD_HEIGHT, SHARE_CARD_WIDTH } from "@/components/workout/WorkoutShareCard";
import { Colors, Typography } from "@/constants/theme";
import type { WorkoutShareCardData } from "@/lib/utils/buildWorkoutShareCard";

/** Exported image size: 4:5 portrait, the largest size feeds and messages show uncropped. */
const IMAGE_WIDTH = 1080;
const IMAGE_HEIGHT = 1350;

type Props = {
  data: WorkoutShareCardData;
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
 * Measures a view in window coordinates for the iPad share popover. Gives up after a
 * moment, so a view that never reports its size can't block sharing.
 */
const measureAnchor = (view: View | null) =>
  new Promise<{ x: number; y: number; width: number; height: number } | undefined>((resolve) => {
    if (Platform.OS !== "ios" || !view) return resolve(undefined);
    const timeout = setTimeout(() => resolve(undefined), 250);
    view.measureInWindow((x, y, width, height) => {
      clearTimeout(timeout);
      resolve({ x, y, width, height });
    });
  });

export default function ShareWorkoutSheet({ data, onShareText, onClose }: Props) {
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const cardRef = useRef<View>(null);
  const imageButtonRef = useRef<View>(null);
  const textButtonRef = useRef<View>(null);
  const busy = useRef(false);
  const [logoReady, setLogoReady] = useState(false);
  const [pending, setPending] = useState<"image" | "text" | null>(null);

  // The card is drawn at a fixed size; on narrow phones the preview shrinks to fit.
  const previewScale = Math.min(1, (windowWidth - 40) / SHARE_CARD_WIDTH);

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
    let uri: string | null = null;
    try {
      if (!(await Sharing.isAvailableAsync())) throw new Error("Sharing unavailable");
      uri = await captureRef(cardRef, { format: "png", quality: 1, result: "tmpfile", ...captureSize() });
      const anchor = await measureAnchor(imageButtonRef.current);
      await Sharing.shareAsync(uri, {
        mimeType: "image/png",
        UTI: "public.png",
        dialogTitle: "Share workout",
        ...(anchor ? { anchor } : {}),
      });
    } catch {
      Alert.alert("Unable to share image", "We couldn’t create the workout image. Please try again.");
    } finally {
      if (uri) releaseCapture(uri);
    }
  });

  const shareText = () => run("text", () => onShareText(textButtonRef.current));

  const handleClose = () => { if (!busy.current) onClose(); };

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

          <View
            style={[styles.preview, { width: SHARE_CARD_WIDTH * previewScale, height: SHARE_CARD_HEIGHT * previewScale }]}
            accessible
            accessibilityRole="image"
            accessibilityLabel={`Workout image preview: ${data.title}`}
          >
            <View style={{ transform: [{ scale: previewScale }], transformOrigin: "top left" }}>
              <WorkoutShareCard ref={cardRef} data={data} onReady={() => setLogoReady(true)} />
            </View>
          </View>

          <View style={styles.actions}>
            <View ref={imageButtonRef} collapsable={false}>
              <ThemedButton
                title="SHARE IMAGE"
                onPress={() => void shareImage()}
                disabled={!logoReady || !!pending}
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
    alignSelf: "center", borderRadius: 12, overflow: "hidden", borderWidth: 1, borderColor: Colors.inputBorder,
  },
  actions: { gap: 12, paddingTop: 20 },
  secondaryButton: { backgroundColor: Colors.background.secondary, borderWidth: 1, borderColor: Colors.inputBorder },
});
