import { ThemedText } from "@/components/themed-text";
import { Colors } from "@/constants/theme";
import { Image, StyleSheet, useWindowDimensions, View } from "react-native";

export const LOGO_IMAGE = require("@/assets/images/full_logo.png");

/** The size StartupAnimation finishes at, so the logo doesn't jump when this takes over from it. */
export function useStartupLogoSize() {
  const { width: screenWidth } = useWindowDimensions();
  const width = screenWidth * 0.787;
  return { width, height: width * (893 / 5270) };
}

type Props = { message?: string };

/** Covers the app with the logo while it gets ready. */
const StartupLogo = ({ message }: Props) => {
  const logoSize = useStartupLogoSize();

  return (
    <View style={styles.screen}>
      <Image source={LOGO_IMAGE} style={logoSize} fadeDuration={0} accessibilityLabel="BuiltMode is loading" />
      {message ? (
        <ThemedText accessibilityLiveRegion="polite" style={styles.message}>
          {message}
        </ThemedText>
      ) : null}
    </View>
  );
};

export default StartupLogo;

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: Colors.background.primary,
  },
  // Positioned on its own so showing it doesn't push the logo up.
  message: { position: "absolute", top: "50%", marginTop: 48, color: Colors.text.secondary, fontSize: 14 },
});
