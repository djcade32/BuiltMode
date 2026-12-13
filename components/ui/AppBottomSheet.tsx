import {
  BottomSheetBackdrop,
  BottomSheetBackdropProps,
  BottomSheetModal,
} from "@gorhom/bottom-sheet";
import { ReactNode, Ref, useCallback, useEffect, useImperativeHandle, useRef } from "react";
import { BackHandler, StyleSheet, useWindowDimensions } from "react-native";
import { Colors } from "@/constants/theme";

/** Lets a sheet close itself with the slide-down animation. */
export type AppBottomSheetRef = { dismiss: () => void };

type Props = {
  /** Called once the sheet has finished closing, however it was closed. */
  onClose: () => void;
  children: ReactNode;
  ref?: Ref<AppBottomSheetRef>;
};

// Tallest a sheet may grow before its content has to scroll.
const MAX_HEIGHT_RATIO = 0.85;

/**
 * The app's standard bottom sheet: themed background, backdrop and drag handle.
 *
 * Mount it only while it should be open. It slides up on mount, and `onClose` runs
 * after the user swipes it down, taps the backdrop, presses Android back, or the
 * sheet calls `ref.dismiss()`. The parent should then stop rendering it.
 *
 * Put scrollable content in `BottomSheetScrollView` so the sheet sizes to fit it.
 */
export default function AppBottomSheet({ onClose, children, ref }: Props) {
  const sheetRef = useRef<BottomSheetModal>(null);
  const { height } = useWindowDimensions();

  useImperativeHandle(ref, () => ({ dismiss: () => sheetRef.current?.dismiss() }), []);

  useEffect(() => {
    sheetRef.current?.present();
  }, []);

  // React Native's Modal closed on Android back; BottomSheetModal does not by default.
  useEffect(() => {
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      sheetRef.current?.dismiss();
      return true;
    });
    return () => subscription.remove();
  }, []);

  const renderBackdrop = useCallback(
    (props: BottomSheetBackdropProps) => (
      <BottomSheetBackdrop {...props} appearsOnIndex={0} disappearsOnIndex={-1} opacity={0.55} />
    ),
    [],
  );

  return (
    <BottomSheetModal
      ref={sheetRef}
      onDismiss={onClose}
      maxDynamicContentSize={height * MAX_HEIGHT_RATIO}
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
