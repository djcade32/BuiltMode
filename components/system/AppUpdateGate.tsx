import AppUpdateModal from "@/components/ui/AppUpdateModal";
import { getUpdateStatus, parseVersionPolicy, UPDATE_CHECK_INTERVAL } from "@/lib/app-version";
import { fetchVersionPolicy } from "@/services/app-version-service";
import { getVersionPlatform, isOptionalUpdateDismissed, useAppVersionStore } from "@/stores/app-version-store";
import { useAuthStore } from "@/stores/auth-store";
import { useWorkoutStore } from "@/stores/workout-store";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { nativeApplicationVersion } from "expo-application";
import { useEffect, useState } from "react";
import { AppState } from "react-native";

export default function AppUpdateGate() {
  const platform = getVersionPlatform();
  const queryClient = useQueryClient();
  const policies = useAppVersionStore((state) => state.policies);
  const dismissals = useAppVersionStore((state) => state.dismissals);
  const draft = useWorkoutStore((state) => state.activeWorkoutDraft);
  const uid = useAuthStore((state) => state.user?.uid);
  const [foreground, setForeground] = useState(AppState.currentState === "active");
  const [now, setNow] = useState(Date.now);
  const policy = platform ? parseVersionPolicy(policies[platform], platform) : null;
  const status = getUpdateStatus(nativeApplicationVersion, policy);
  // Keep the full active/finishing flow available, including after a cold restart.
  const finishingExistingWorkout = !!draft && !!uid && draft.uid === uid
    && (draft.status === "active" || draft.status === "finishing");
  const dismissed = !!platform && !!policy
    && isOptionalUpdateDismissed(dismissals[platform], policy.latestVersion, now);
  const visible = foreground && !!policy && !finishingExistingWorkout
    && (status === "required" || (status === "optional" && !dismissed));

  const { refetch } = useQuery({
    queryKey: ["app-version-policy", platform],
    enabled: !!platform && !!nativeApplicationVersion,
    queryFn: async () => {
      if (!platform) return null;
      try {
        const latest = await fetchVersionPolicy(platform);
        // A successful missing policy explicitly disables restrictions. Errors do not.
        useAppVersionStore.getState().setPolicy(platform, latest);
        return latest;
      } catch (error) {
        console.warn("Unable to check app version", error);
        throw error;
      }
    },
    staleTime: UPDATE_CHECK_INTERVAL,
    retry: false,
    refetchOnMount: "always",
    refetchOnWindowFocus: false,
  });

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      setForeground(state === "active");
      if (state !== "active") return;
      setNow(Date.now());
      const lastCheck = queryClient.getQueryState(["app-version-policy", platform])?.dataUpdatedAt ?? 0;
      // Recheck a mandatory policy immediately after returning from the store.
      if (status === "required" || Date.now() - lastCheck >= UPDATE_CHECK_INTERVAL) void refetch();
    });
    return () => subscription.remove();
  }, [platform, queryClient, refetch, status]);

  useEffect(() => {
    useAppVersionStore.setState({ promptVisible: visible });
    return () => { useAppVersionStore.setState({ promptVisible: false }); };
  }, [visible]);

  if (!visible || !policy || !platform) return null;
  return <AppUpdateModal
    key={`${platform}:${policy.latestVersion}:${status}`}
    policy={policy}
    required={status === "required"}
    onDismiss={() => {
      useAppVersionStore.getState().dismiss(platform, policy.latestVersion);
      setNow(Date.now());
    }}
    onRetry={() => { void refetch(); }}
  />;
}
