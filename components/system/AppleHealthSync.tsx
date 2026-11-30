import { processAppleHealthExports, retryPendingAppleHealthExports } from "@/services/apple-health-service";
import { useAppleHealthExportStore } from "@/stores/apple-health-export-store";
import { useAppleHealthPreferencesStore } from "@/stores/apple-health-preferences-store";
import { useEffect, useState } from "react";
import { AppState, Platform } from "react-native";

export default function AppleHealthSync({ uid }: { uid: string }) {
  const jobs = useAppleHealthExportStore((state) => state.jobs);
  const optedIn = useAppleHealthPreferencesStore((state) => state.enabledByUid[uid] === true);
  const [active, setActive] = useState(AppState.currentState === "active");

  useEffect(() => {
    if (Platform.OS !== "ios" || !uid) return;
    const subscription = AppState.addEventListener("change", (state) => setActive(state === "active"));
    return () => subscription.remove();
  }, [uid]);

  useEffect(() => {
    if (Platform.OS === "ios" && uid && active && optedIn) retryPendingAppleHealthExports(uid);
  }, [uid, active, optedIn]);

  useEffect(() => {
    if (Platform.OS !== "ios" || !uid || !active) return;
    void processAppleHealthExports(uid).catch((error) => {
      console.warn("Apple Health export processing failed:", error);
    });
  }, [uid, active, optedIn, jobs]);

  return null;
}
