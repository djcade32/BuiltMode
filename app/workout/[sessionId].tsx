import { sharedWorkoutDestination } from "@/lib/utils/appLinks";
import { Colors, Typography } from "@/constants/theme";
import { useAuthStore } from "@/stores/auth-store";
import { usePendingAppLinkStore } from "@/stores/pending-app-link-store";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect } from "react";
import { Text, View } from "react-native";

export default function ReceiveSharedWorkout() {
  const { sessionId } = useLocalSearchParams<{ sessionId: string }>();
  const auth = useAuthStore();
  const { isHydrated, receive } = usePendingAppLinkStore();
  const router = useRouter();
  const destination = sharedWorkoutDestination(sessionId);

  useEffect(() => {
    if (!auth.isHydrated || !isHydrated) return;
    const workout = sharedWorkoutDestination(sessionId);
    if (!workout) return;
    receive(workout, auth.isAuthenticated ? auth.user?.uid ?? null : null);
    router.replace("/");
  }, [auth.isHydrated, auth.isAuthenticated, auth.user?.uid, isHydrated, receive, router, sessionId]);

  return <View style={{ flex: 1, justifyContent: "center", alignItems: "center", backgroundColor: Colors.background.primary }}>
    <Stack.Screen options={{ headerShown: false }} />
    <Text maxFontSizeMultiplier={Typography.maxFontScale.default} style={{ color: Colors.text.primary }}>{destination ? "Opening workout…" : "This workout link is invalid."}</Text>
    {!destination && <Text maxFontSizeMultiplier={Typography.maxFontScale.default} accessibilityRole="button" onPress={() => router.replace("/")} style={{ color: Colors.accent.primary, marginTop: 20 }}>Open BuiltMode</Text>}
  </View>;
}
