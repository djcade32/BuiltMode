import RecapShareCard from "@/components/recap/RecapShareCard";
import { ThemedText } from "@/components/themed-text";
import AppBottomSheet, { type AppBottomSheetRef } from "@/components/ui/AppBottomSheet";
import SheetCloseButton from "@/components/ui/SheetCloseButton";
import ThemedButton from "@/components/ui/ThemedButton";
import { SHARE_CARD_HEIGHT, SHARE_CARD_RADIUS, SHARE_CARD_WIDTH } from "@/components/workout/WorkoutShareCard";
import { Colors, Typography } from "@/constants/theme";
import { isInstagramInstalled, shareImage, shareToInstagramStory } from "@/lib/utils/shareImage";
import { pluralize } from "@/lib/utils/yearRecap";
import type { YearRecap } from "@builtmode/shared/schemas/yearRecap";
import { FontAwesome } from "@expo/vector-icons";
import { BottomSheetScrollView } from "@gorhom/bottom-sheet";
import { useEffect, useRef, useState } from "react";
import { Alert, StyleSheet, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

type Props = { recap: YearRecap; username?: string; onClose: () => void };

export default function ShareRecapSheet({ recap, username, onClose }: Props) {
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const sheetRef = useRef<AppBottomSheetRef>(null);
  const cardRef = useRef<View>(null);
  const imageButtonRef = useRef<View>(null);
  const [ready, setReady] = useState(false);
  const [pending, setPending] = useState<"image" | "story" | null>(null);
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

  const handleShareImage = async () => {
    setPending("image");
    try {
      await shareImage({
        card: cardRef,
        height: SHARE_CARD_HEIGHT,
        message: `${pluralize(recap.activeDateKeys.length, "day")} built in ${recap.year} with BuiltMode 💪`,
        filename: `builtmode-${recap.year}`,
        title: "Share your year",
        anchorView: imageButtonRef.current,
      });
    } catch {
      Alert.alert("Unable to share image", "We couldn’t create your recap image. Please try again.");
    } finally {
      setPending(null);
    }
  };

  const handleShareStory = async () => {
    setPending("story");
    try {
      await shareToInstagramStory(cardRef, SHARE_CARD_HEIGHT);
    } catch {
      Alert.alert("Unable to share to Instagram", "We couldn’t open Instagram. Try Share Image instead.");
    } finally {
      setPending(null);
    }
  };

  // The card is drawn at a fixed size; on narrow phones the preview shrinks to fit.
  const scale = Math.min(1, (windowWidth - 40) / SHARE_CARD_WIDTH);

  return (
    // The sheet can't be closed while an image is being prepared.
    <AppBottomSheet ref={sheetRef} onClose={onClose} dismissible={!pending}>
      <BottomSheetScrollView
        contentContainerStyle={[styles.container, { paddingBottom: Math.max(insets.bottom, 28) }]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <ThemedText style={styles.title}>Share Your Year</ThemedText>
          <SheetCloseButton onPress={() => sheetRef.current?.dismiss()} disabled={!!pending} />
        </View>
        <View
          style={[styles.preview, {
            width: SHARE_CARD_WIDTH * scale, height: SHARE_CARD_HEIGHT * scale, borderRadius: SHARE_CARD_RADIUS * scale,
          }]}
          accessible
          accessibilityRole="image"
          accessibilityLabel={`${recap.year} recap image preview`}
        >
          <View style={{ transform: [{ scale }], transformOrigin: "top left" }}>
            <RecapShareCard ref={cardRef} recap={recap} handle={username ? `@${username}` : undefined} onReady={() => setReady(true)} />
          </View>
        </View>
        <View style={styles.actions}>
          <View ref={imageButtonRef} collapsable={false}>
            <ThemedButton
              title="SHARE IMAGE"
              onPress={() => void handleShareImage()}
              disabled={!ready || !!pending}
              isLoading={pending === "image"}
            />
          </View>
          {canShareToStory ? (
            <ThemedButton
              title="SHARE TO INSTAGRAM STORY"
              preIcon={{ familyIcon: FontAwesome, name: "instagram", size: 18, color: Colors.accent.primary }}
              onPress={() => void handleShareStory()}
              disabled={!ready || !!pending}
              isLoading={pending === "story"}
              style={styles.secondaryButton}
              textStyle={{ color: Colors.accent.primary }}
            />
          ) : null}
        </View>
      </BottomSheetScrollView>
    </AppBottomSheet>
  );
}

const styles = StyleSheet.create({
  container: { paddingTop: 6, paddingHorizontal: 20 },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 16 },
  title: { fontSize: 20, lineHeight: 26, fontFamily: Typography.family.primary.bold },
  preview: { alignSelf: "center", overflow: "hidden", borderWidth: 1, borderColor: Colors.inputBorder },
  actions: { gap: 12, paddingTop: 20 },
  secondaryButton: { backgroundColor: Colors.background.secondary, borderWidth: 1, borderColor: Colors.inputBorder },
});
