import { FontAwesome, Ionicons } from "@expo/vector-icons";
import { BottomSheetScrollView } from "@gorhom/bottom-sheet";
import { useEffect, useRef, useState, type RefObject } from "react";
import { Alert, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Defs, Pattern, Rect } from "react-native-svg";
import { ThemedText } from "@/components/themed-text";
import AppBottomSheet, { AppBottomSheetRef } from "@/components/ui/AppBottomSheet";
import SheetCloseButton from "@/components/ui/SheetCloseButton";
import ThemedButton from "@/components/ui/ThemedButton";
import MuscleShareCard from "@/components/workout/MuscleShareCard";
import RunCommitmentCard from "@/components/workout/RunCommitmentCard";
import RunSignatureCard, { RUN_STICKER_HEIGHT } from "@/components/workout/RunSignatureCard";
import StickerShareCard, { STICKER_CARD_HEIGHT } from "@/components/workout/StickerShareCard";
import TargetShareCard from "@/components/workout/TargetShareCard";
import WorkoutShareCard, { SHARE_CARD_HEIGHT, SHARE_CARD_RADIUS, SHARE_CARD_WIDTH } from "@/components/workout/WorkoutShareCard";
import { Colors, Typography } from "@/constants/theme";
import type { WorkoutShareCardData } from "@/lib/utils/buildWorkoutShareCard";
import { isInstagramInstalled, shareImage as openShareSheet, shareToInstagramStory } from "@/lib/utils/shareImage";
import { getMuscleCharts, type MuscleChart } from "@/lib/utils/workoutMuscles";

/** Space between previews when there is more than one. */
const PREVIEW_GAP = 12;

type CardKind = "target" | "run" | "workout" | "muscles" | "photo" | "runSticker" | "sticker";

const PREVIEW_LABELS: Record<CardKind, string> = {
  target: "Weekly target image preview",
  run: "Run image preview",
  workout: "Workout image preview",
  muscles: "Muscles trained image preview",
  runSticker: "See-through run image preview",
  sticker: "See-through workout image preview",
  photo: "Workout photo preview",
};

const isSeeThrough = (kind: CardKind) => kind === "sticker" || kind === "runSticker";

/** The see-through cards are shorter than the others, so they aren't shared with empty space. */
const cardHeight = (kind: CardKind) => {
  if (kind === "sticker") return STICKER_CARD_HEIGHT;
  return kind === "runSticker" ? RUN_STICKER_HEIGHT : SHARE_CARD_HEIGHT;
};

const CHART_LABELS: Record<MuscleChart, string> = { body: "Body map", bars: "Bar chart", radar: "Radar chart" };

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

/** The usual "this is see-through" pattern, behind the see-through cards' previews. */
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
    run: useRef<View>(null),
    workout: useRef<View>(null),
    muscles: useRef<View>(null),
    runSticker: useRef<View>(null),
    sticker: useRef<View>(null),
    photo: useRef<View>(null),
  };
  const imageButtonRef = useRef<View>(null);
  const textButtonRef = useRef<View>(null);
  const busy = useRef(false);
  const sheetRef = useRef<AppBottomSheetRef>(null);
  const [ready, setReady] = useState<Record<CardKind, boolean>>({
    target: false,
    run: false,
    workout: false,
    muscles: false,
    runSticker: false,
    sticker: false,
    photo: false,
  });
  const [page, setPage] = useState(0);
  const [pending, setPending] = useState<"image" | "story" | "text" | null>(null);
  const [muscleChart, setMuscleChart] = useState<MuscleChart>("body");
  const [hasChangedChart, setHasChangedChart] = useState(false);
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
    ...(data.run ? ["run" as const] : []),
    "workout",
    ...(data.muscles ? ["muscles" as const] : []),
    ...(photoUri ? ["photo" as const] : []),
    // Always last: these are for placing over another picture, not finished images.
    ...(data.run?.paceSignature ? ["runSticker" as const] : []),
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
      await openShareSheet({
        card: cardRefs[selected],
        height: cardHeight(selected),
        message: `Check out my workout! 💪\nTry it in BuiltMode: ${link}`,
        filename: "builtmode-workout",
        title: "Share workout",
        anchorView: imageButtonRef.current,
      });
    } catch {
      Alert.alert("Unable to share image", "We couldn’t create the workout image. Please try again.");
    }
  });

  const shareStory = () => run("story", async () => {
    try {
      // With a workout photo, a see-through card goes over it as the Story's background.
      const background = isSeeThrough(selected) && photoUri ? photoUri : undefined;
      await shareToInstagramStory(cardRefs[selected], cardHeight(selected), background);
    } catch {
      Alert.alert("Unable to share to Instagram", "We couldn’t open Instagram. Try Share Image instead.");
    }
  });

  const shareText = () => run("text", () => onShareText(textButtonRef.current));

  const showNextChart = () => {
    if (!data.muscles) return;
    const charts = getMuscleCharts(data.muscles);
    setMuscleChart(charts[(charts.indexOf(muscleChart) + 1) % charts.length]);
    setHasChangedChart(true);
  };

  const handleClose = () => { if (!busy.current) sheetRef.current?.dismiss(); };

  const renderCard = (kind: CardKind) => {
    const onReady = () => setReady((current) => ({ ...current, [kind]: true }));
    if (kind === "sticker") {
      return <StickerShareCard ref={cardRefs.sticker} data={data} onReady={onReady} />;
    }
    if (kind === "runSticker" && data.run) {
      return (
        <RunSignatureCard ref={cardRefs.runSticker} run={data.run} week={data.week} handle={data.handle} isSeeThrough onReady={onReady} />
      );
    }
    if (kind === "run" && data.run) {
      const RunCard = data.run.paceSignature ? RunSignatureCard : RunCommitmentCard;
      return <RunCard ref={cardRefs.run} run={data.run} week={data.week} handle={data.handle} onReady={onReady} />;
    }
    if (kind === "target" && data.target) {
      return <TargetShareCard ref={cardRefs.target} target={data.target} handle={data.handle} onReady={onReady} />;
    }
    if (kind === "muscles" && data.muscles) {
      return (
        <MuscleShareCard
          ref={cardRefs.muscles}
          data={data}
          muscles={data.muscles}
          chart={muscleChart}
          onReady={onReady}
        />
      );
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

  const renderPreview = (kind: CardKind) => {
    const isMuscleCard = kind === "muscles";
    return (
      <Pressable
        key={kind}
        style={[styles.preview, {
          width: previewWidth,
          height: cardHeight(kind) * previewScale,
          borderRadius: SHARE_CARD_RADIUS * previewScale,
        }]}
        // Only the muscle card changes when tapped, and not while its image is being made.
        onPress={isMuscleCard ? showNextChart : undefined}
        disabled={!isMuscleCard || !!pending}
        accessible
        accessibilityRole={isMuscleCard ? "button" : "image"}
        accessibilityLabel={`${PREVIEW_LABELS[kind]}: ${data.title}`}
        accessibilityValue={isMuscleCard ? { text: CHART_LABELS[muscleChart] } : undefined}
        accessibilityHint={isMuscleCard ? "Shows the next chart" : undefined}
      >
        {isSeeThrough(kind) ? <Checkerboard /> : null}
        <View style={{ transform: [{ scale: previewScale }], transformOrigin: "top left" }}>
          {renderCard(kind)}
        </View>
        {/* Outside the card, so it isn't in the shared image. Shrinks to the icon after the first tap. */}
        {isMuscleCard ? (
          <View style={styles.tapHint}>
            <Ionicons name="repeat" size={13} color={Colors.text.primary} />
            {hasChangedChart ? null : <ThemedText style={styles.tapHintText}>Tap to change</ThemedText>}
          </View>
        ) : null}
      </Pressable>
    );
  };

  return (
    // The sheet can't be closed while an image or text share is being prepared. Swiping
    // through the previews would nudge the sheet, so only the handle swipes it down.
    <AppBottomSheet ref={sheetRef} onClose={onClose} dismissible={!pending} swipeFromHandleOnly>
      {/* Scrolls only on small phones, where the preview and buttons don't fit. */}
      <BottomSheetScrollView contentContainerStyle={[styles.container, { paddingBottom: Math.max(insets.bottom, 28) }]}
        showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <ThemedText style={styles.title}>Share Workout</ThemedText>
          <SheetCloseButton onPress={handleClose} disabled={!!pending} />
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
  preview: {
    alignSelf: "center", overflow: "hidden", borderWidth: 1, borderColor: Colors.inputBorder,
  },
  tapHint: {
    position: "absolute", top: 12, right: 12, height: 26, minWidth: 26, paddingHorizontal: 6, borderRadius: 13,
    flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6,
    backgroundColor: Colors.inputBorder, borderWidth: 1, borderColor: "#4B515A",
  },
  tapHintText: {
    fontSize: 11, lineHeight: 14, fontFamily: Typography.family.primary.semibold, color: Colors.text.primary,
  },
  carousel: { flexGrow: 0, marginHorizontal: -20 },
  dots: { flexDirection: "row", justifyContent: "center", gap: 6, marginTop: 14 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: Colors.inputBorder },
  dotSelected: { width: 18, backgroundColor: Colors.accent.primary },
  actions: { gap: 12, paddingTop: 20 },
  secondaryButton: { backgroundColor: Colors.background.secondary, borderWidth: 1, borderColor: Colors.inputBorder },
});
