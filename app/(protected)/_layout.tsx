import PendingMilestoneNotification from "@/components/system/PendingMilestoneNotification";
import AppIconBadgeSync from "@/components/system/AppIconBadgeSync";
import AppleHealthSync from "@/components/system/AppleHealthSync";
import ActiveWorkoutKeepAwake from "@/components/system/ActiveWorkoutKeepAwake";
import AppReviewPrompt from "@/components/system/AppReviewPrompt";
import HealthAccessPrompt from "@/components/system/HealthAccessPrompt";
import TermsAcceptanceGate from "@/components/auth/TermsAcceptanceGate";
import HomeTimezoneSync from "@/components/system/HomeTimezoneSync";
import PendingWorkoutPublisher from "@/components/system/PendingWorkoutPublisher";
import PendingAppLink from "@/components/system/PendingAppLink";
import StartupLogo from "@/components/system/StartupLogo";
import {
  handleInitialNotification,
  registerPushToken,
  subscribeToForegroundNotifications,
  subscribeToNotificationOpens,
  subscribeToPushTokenRefresh,
} from "@/services/notification-service";
import { useHomeWidgets } from "@/hooks/useHomeWidgets";
import { useAuthStore } from "@/stores/auth-store";
import { useWorkoutStore } from "@/stores/workout-store";
import { Redirect, Stack, usePathname, useRouter } from "expo-router";
import { useEffect } from "react";
import { AppState } from "react-native";
import { MenuProvider } from "react-native-popup-menu";

const ProtectedLayout = () => {
  const { isAuthenticated, isHydrated, user } = useAuthStore();
  if (!isHydrated) return <StartupLogo />;
  if (!isAuthenticated || !user?.uid) return <Redirect href="/(auth)/signin" />;
  return (
    <TermsAcceptanceGate key={user.uid} uid={user.uid}>
      <AcceptedApp />
    </TermsAcceptanceGate>
  );
};

// Mount effects and navigators only after the agreement is confirmed.
const AcceptedApp = () => {
  const { isAuthenticated, isHydrated, user } = useAuthStore();
  const { activeWorkoutDraft } = useWorkoutStore();

  const router = useRouter();
  const pathname = usePathname();

  useHomeWidgets();

  useEffect(() => {
    const unsubscribeForeground = subscribeToForegroundNotifications();
    const unsubscribeNotificationOpen = subscribeToNotificationOpens();

    handleInitialNotification();

    return () => {
      unsubscribeForeground();
      unsubscribeNotificationOpen();
    };
  }, []);

  useEffect(() => {
    if (!isHydrated || !isAuthenticated || !activeWorkoutDraft) return;

    const targetPath =
      activeWorkoutDraft.status === "finishing" ? "/(protected)/workoutComplete" : "/(protected)/activeWorkout";

    const currentPath =
      pathname === "/workoutComplete"
        ? "/(protected)/workoutComplete"
        : pathname === "/activeWorkout"
          ? "/(protected)/activeWorkout"
          : pathname;

    // The PR screen opens over Active Workout and Workout Complete, so don't redirect away from it.
    const isViewingExercise = !!pathname?.startsWith("/exercise/");
    if (currentPath !== targetPath && !isViewingExercise) {
      router.replace(targetPath);
    }
  }, [isHydrated, isAuthenticated, activeWorkoutDraft, pathname, router]);

  useEffect(() => {
    if (!user?.uid) return;
    registerPushToken();

    const unsubscribe = subscribeToPushTokenRefresh();

    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") void registerPushToken();
    });
    return () => {
      unsubscribe();
      subscription.remove();
    };
  }, [user?.uid]);

  if (!isHydrated) {
    return null;
  }

  if (!isAuthenticated) {
    return <Redirect href="/(auth)/signin" />;
  }

  return (
    <MenuProvider>
      {activeWorkoutDraft?.status === "active" && activeWorkoutDraft.uid === user?.uid
        ? <ActiveWorkoutKeepAwake /> : null}
      <PendingAppLink />
      <PendingMilestoneNotification />
      <HomeTimezoneSync />
      <AppleHealthSync uid={user!.uid} />
      <AppIconBadgeSync uid={user!.uid} />
      <AppReviewPrompt uid={user!.uid} />
      <HealthAccessPrompt uid={user!.uid} />
      {pathname !== "/workoutComplete" ? <PendingWorkoutPublisher /> : null}
      <Stack>
        <Stack.Screen name="(onboarding)" options={{ headerShown: false }} />
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen
          name="activeWorkout"
          options={{
            headerShown: false,
            presentation: "fullScreenModal",
            animation: "fade",
          }}
        />
        <Stack.Screen
          name="workoutComplete"
          options={{
            headerShown: false,
            presentation: "fullScreenModal",
            animation: "fade",
          }}
        />
        <Stack.Screen name="(workoutHistoryDetails)/[sessionId]" options={{ headerShown: false }} />
        <Stack.Screen name="exercise/[exerciseId]" options={{ headerShown: false }} />
        <Stack.Screen name="personalRecords" options={{ headerShown: false }} />
        <Stack.Screen name="notificationInbox" options={{ headerShown: false }} />
        <Stack.Screen
          name="yearRecap"
          options={{
            headerShown: false,
            presentation: "fullScreenModal",
            animation: "fade",
          }}
        />
      </Stack>
    </MenuProvider>
  );
};

export default ProtectedLayout;
