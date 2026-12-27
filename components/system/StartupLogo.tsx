import { ThemedText } from "@/components/themed-text";
import { Colors } from "@/constants/theme";
import { Image, StyleSheet, View } from "react-native";

// Matches expo-splash-screen's imageWidth in app.json, so the logo doesn't move when the launch screen goes away.
const LOGO_SIZE = 200;

type Props = { message?: string };

/** Looks like the native launch screen, to cover the app while it gets ready. */
const StartupLogo = ({ message }: Props) => (
  <View style={styles.screen}>
    <Image
      source={require("@/assets/images/full_logo.png")}
      style={styles.logo}
      accessibilityLabel="BuiltMode is loading"
    />
    {message ? (
      <ThemedText accessibilityLiveRegion="polite" style={styles.message}>
        {message}
      </ThemedText>
    ) : null}
  </View>
);

export default StartupLogo;

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: Colors.background.primary,
  },
  logo: { width: LOGO_SIZE, height: LOGO_SIZE, resizeMode: "contain" },
  // Positioned on its own so showing it doesn't push the logo up.
  message: { position: "absolute", top: "50%", marginTop: 48, color: Colors.text.secondary, fontSize: 14 },
});
