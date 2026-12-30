import { ThemedText } from "@/components/themed-text";
import { Colors, Typography } from "@/constants/theme";
import { Feather } from "@expo/vector-icons";
import type { ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View, type GestureResponderEvent } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

type Props = {
  title: string;
  onClose: () => void;
  /** The story's position. Left out when there is only one screen. */
  progress?: { index: number; count: number };
  onBack?: () => void;
  /** Left out on the last screen, which has its own buttons. */
  onNext?: () => void;
  /** Drawn behind the content, up to the edges of the screen. */
  background?: ReactNode;
  children: ReactNode;
};

/** Tapping this much of the left side goes back. The rest goes forward. */
const BACK_SIDE = 1 / 3;

/** The parts every recap screen shares: progress, Close, Back, Next and tapping the sides to move. */
export default function RecapFrame({ title, onClose, progress, onBack, onNext, background, children }: Props) {
  // SafeAreaView can miss the status bar while a full-screen modal is opening.
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const handleSideTap = ({ nativeEvent }: GestureResponderEvent) => {
    if (nativeEvent.pageX < width * BACK_SIDE) onBack?.();
    else onNext?.();
  };
  return (
    <View style={styles.screen}>
      {background}
      <View style={[styles.content, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
        {progress ? (
          <View
            style={styles.progress}
            accessible
            accessibilityRole="progressbar"
            accessibilityLabel={`Screen ${progress.index + 1} of ${progress.count}`}
          >
            {Array.from({ length: progress.count }, (_, index) => (
              <View key={index} style={[styles.segment, index <= progress.index && styles.segmentDone]} />
            ))}
          </View>
        ) : null}
        <View style={styles.header}>
          <ThemedText style={styles.title}>{title}</ThemedText>
          <Pressable style={styles.close} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close recap">
            <Feather name="x" size={24} color={Colors.text.primary} />
          </Pressable>
        </View>
        {/* Scrolls only on small phones or with large text, when a screen doesn't fit. */}
        <ScrollView contentContainerStyle={styles.scroll} alwaysBounceVertical={false} showsVerticalScrollIndicator={false}>
          {/* Not accessible itself, so screen readers still reach the content. They use the buttons to move. */}
          <Pressable style={styles.body} onPress={handleSideTap} accessible={false}>
            {children}
          </Pressable>
        </ScrollView>
        {onNext ? (
          <View style={styles.nav}>
            {onBack ? (
              <Pressable style={styles.navButton} onPress={onBack} accessibilityRole="button">
                <ThemedText style={[styles.navText, { color: Colors.gray }]}>Back</ThemedText>
              </Pressable>
            ) : <View />}
            <Pressable style={[styles.navButton, styles.next]} onPress={onNext} accessibilityRole="button">
              <ThemedText style={styles.navText}>{onBack ? "Next" : "Start"}</ThemedText>
            </Pressable>
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background.primary },
  // Keeps lines readable on tablets.
  content: { flex: 1, width: "100%", maxWidth: 480, alignSelf: "center" },
  progress: { flexDirection: "row", gap: 5, marginHorizontal: 32, marginTop: 8 },
  segment: { flex: 1, height: 3, borderRadius: 2, backgroundColor: "#3A3F47" },
  segmentDone: { backgroundColor: Colors.accent.primary },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginHorizontal: 32 },
  title: { fontFamily: Typography.family.primary.semibold, fontSize: 13, color: Colors.gray },
  close: { width: 44, height: 48, marginRight: -12, alignItems: "center", justifyContent: "center" },
  scroll: { flexGrow: 1 },
  body: { flexGrow: 1, paddingHorizontal: 32, paddingTop: 20, paddingBottom: 16 },
  nav: { flexDirection: "row", justifyContent: "space-between", marginHorizontal: 32 },
  navButton: { minWidth: 72, minHeight: 48, justifyContent: "center" },
  next: { alignItems: "flex-end" },
  navText: { fontFamily: Typography.family.primary.semibold, fontSize: 15 },
});
