import {
  BottomSheetBackdrop,
  BottomSheetBackdropProps,
  BottomSheetModal,
} from "@gorhom/bottom-sheet";
import { ReactNode, Ref, useCallback, useEffect, useImperativeHandle, useMemo, useRef } from "react";
import { BackHandler, Keyboard, Pressable, StyleSheet, useWindowDimensions } from "react-native";
import { useKeyboardState } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Colors } from "@/constants/theme";

/** Lets a sheet close itself with the slide-down animation. */
export type AppBottomSheetRef = { dismiss: () => void };

type Props = {
  /** Called once the sheet has finished closing, however it was closed. */
  onClose: () => void;
  /**
   * A fixed height such as "88%", for sheets whose content should not move as it
   * changes. Leave it out to size the sheet to its content.
   */
  height?: `${number}%`;
  /**
   * Only the handle at the top swipes the sheet down. Use it when the content has its
   * own drag gestures, such as a drag-to-reorder list, so the two don't fight.
   */
  swipeFromHandleOnly?: boolean;
  /**
   * Set to false while the sheet must stay open, such as during a save. Swiping, the
   * backdrop and Android back then do nothing. Defaults to true.
   */
  dismissible?: boolean;
  children: ReactNode;
  ref?: Ref<AppBottomSheetRef>;
};

// Tallest a sheet may grow before its content has to scroll.
const MAX_HEIGHT_RATIO = 0.85;

/**
 * The tallest a content-sized sheet may be. While the keyboard is open the sheet moves up
 * above it, so it must also fit between the keyboard and the status bar; otherwise its
 * handle goes off the top of the screen. Its content scrolls instead.
 */
function useMaxSheetHeight(top: number) {
  const { height } = useWindowDimensions();
  const keyboardHeight = useKeyboardState((state) => (state.isVisible ? state.height : 0));
  return Math.min(height * MAX_HEIGHT_RATIO, height - top - keyboardHeight);
}

/**
 * The app's standard bottom sheet: themed background, backdrop and drag handle.
 *
 * Mount it only while it should be open. It slides up on mount, and `onClose` runs
 * after the user swipes it down, taps the backdrop, presses Android back, or the
 * sheet calls `ref.dismiss()`. The parent should then stop rendering it.
 *
 * Put scrollable content in `BottomSheetScrollView` so the sheet sizes to fit it.
 *
 * Text inputs: use `Input` with `inBottomSheet` (or `BottomSheetTextInput`) so the sheet
 * moves above the keyboard. A plain TextInput is hidden behind it.
 *
 * Controlled inputs: the content is drawn through a portal, which passes it new props one
 * render late. A Picker or TextInput whose value is state in the component that renders
 * this sheet will briefly snap back to the old value. Keep that state in a component
 * rendered inside the sheet instead.
 */
export default function AppBottomSheet({
  onClose, height: fixedHeight, swipeFromHandleOnly = false, dismissible = true, children, ref,
}: Props) {
  const sheetRef = useRef<BottomSheetModal>(null);
  const { top } = useSafeAreaInsets();
  const maxHeight = useMaxSheetHeight(top);
  const snapPoints = useMemo(() => (fixedHeight ? [fixedHeight] : undefined), [fixedHeight]);

  useImperativeHandle(ref, () => ({ dismiss: () => sheetRef.current?.dismiss() }), []);

  useEffect(() => {
    sheetRef.current?.present();
  }, []);

  // React Native's Modal closed on Android back; BottomSheetModal does not by default.
  useEffect(() => {
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      if (dismissible) sheetRef.current?.dismiss();
      return true;
    });
    return () => subscription.remove();
  }, [dismissible]);

  // Close the keyboard as soon as the sheet starts closing, while its text input still
  // exists. On Android, removing a focused input hands focus to the next input on the
  // screen (such as a set's field), which keeps the keyboard open.
  const handleAnimate = useCallback((_fromIndex: number, toIndex: number) => {
    if (toIndex === -1) Keyboard.dismiss();
  }, []);

  // The backdrop closes the sheet through dismiss(), like the buttons and Android back.
  // The library's own backdrop close can be undone when the keyboard closes at the same time.
  const renderBackdrop = useCallback(
    (props: BottomSheetBackdropProps) => (
      <BottomSheetBackdrop {...props} appearsOnIndex={0} disappearsOnIndex={-1} opacity={0.55} pressBehavior="none">
        {dismissible && (
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => sheetRef.current?.dismiss()}
            accessibilityRole="button"
            accessibilityLabel="Close sheet"
          />
        )}
      </BottomSheetBackdrop>
    ),
    [dismissible],
  );

  return (
    <BottomSheetModal
      ref={sheetRef}
      onDismiss={onClose}
      onAnimate={handleAnimate}
      snapPoints={snapPoints}
      enableDynamicSizing={!fixedHeight}
      enableContentPanningGesture={!swipeFromHandleOnly}
      enablePanDownToClose={dismissible}
      // Only applies while a BottomSheetTextInput (Input with inBottomSheet) is focused:
      // the sheet rises above the keyboard and drops back when it closes. On Android the
      // KeyboardProvider keeps the app's view full height, so the sheet library moves the
      // sheet itself there too (its default android_keyboardInputMode).
      keyboardBlurBehavior="restore"
      maxDynamicContentSize={maxHeight}
      // Sheets stay below the status bar. When the keyboard pushes a fixed-height sheet
      // up, its top stops here and its content shrinks to fit above the keyboard,
      // instead of the handle going off the top of the screen. A "%" height is a share
      // of the screen below the status bar.
      topInset={top}
      backdropComponent={renderBackdrop}
      backgroundStyle={styles.background}
      handleIndicatorStyle={styles.handle}
    >
      {children}
    </BottomSheetModal>
  );
}

const styles = StyleSheet.create({
  background: {
    backgroundColor: Colors.background.primary,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderWidth: 1,
    borderColor: Colors.inputBorder,
  },
  handle: { width: 42, height: 4, backgroundColor: Colors.inputBorder },
});
