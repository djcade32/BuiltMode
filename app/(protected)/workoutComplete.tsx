import WorkoutMilestoneAnnouncements from "@/components/workout/WorkoutMilestoneAnnouncements";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import WorkoutPledgesSection from "@/components/crews/WorkoutPledgesSection";
import NewRecordsSection from "@/components/workout/NewRecordsSection";
import ShareWorkoutSheet from "@/components/workout/ShareWorkoutSheet";
import SupersetSummary from "@/components/workout/SupersetSummary";
import { getWorkoutGroups } from "@/lib/utils/workoutGroups";
import { ThemedText } from "@/components/themed-text";
import { ThemedView } from "@/components/themed-view";
import ThemedButton from "@/components/ui/ThemedButton";
import { Border, Colors, Typography } from "@/constants/theme";
import { useQuery } from "@/hooks/useQuery";
import { useWorkoutCalories } from "@/hooks/workouts/useWorkoutCalories";
import ModalScreenTourProvider from "@/components/tours/ModalScreenTourProvider";
import { useFirstVisitTour } from "@/hooks/tours/useFirstVisitTour";
import { useTourScrollOffset } from "@/hooks/tours/useTourScrollOffset";
import { TOUR_IDS } from "@/lib/tours/tourConfig";
import { getWorkoutCompleteSteps, WORKOUT_COMPLETE_TOUR_TARGETS } from "@/lib/tours/workoutCompleteTours";
import { uploadImageAsync } from "@/lib/firestorage";
import { buildSharedWorkoutUrl } from "@/lib/utils/appLinks";
import { breakdownSeconds } from "@/lib/utils/conversions";
import { buildWorkoutShareCard } from "@/lib/utils/buildWorkoutShareCard";
import { formatWorkoutShareMessage } from "@/lib/utils/formatWorkoutShareMessage";
import { ExerciseMetricType } from "@/packages/shared/src";
import { retryAppleHealthExport } from "@/services/apple-health-service";
import { getHealthAppName, isHealthExportPlatform } from "@/services/health-platform";
import { fetchUserStats } from "@/services/user-service";
import { publishCompletedWorkoutToFeed } from "@/services/workout-service";
import { appleHealthExportKey, useAppleHealthExportStore } from "@/stores/apple-health-export-store";
import { useUserStore } from "@/stores/user-store";
import { useAppReviewStore } from "@/stores/app-review-store";
import { useWorkoutStore } from "@/stores/workout-store";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { TourTarget } from "@wrack/react-native-tour-guide";
import { useQueryClient } from "@tanstack/react-query";
import * as ImagePicker from "expo-image-picker";
import { Redirect, useRouter } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  findNodeHandle,
  Image,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  View,
} from "react-native";

const WorkoutComplete = () => {
  const router = useRouter();
  const { duration, completeWorkoutResponse, clearWorkout, activeWorkoutDraft } = useWorkoutStore();
  const { user } = useUserStore();
  const queryClient = useQueryClient();

  // Refresh crews on the way out, once the server has had time to count this workout.
  useEffect(() => () => {
    queryClient.invalidateQueries({ queryKey: ["crew-details"] });
  }, [queryClient]);
  useEffect(() => {
    if (user?.uid && activeWorkoutDraft?.uid === user.uid && activeWorkoutDraft.status === "finishing"
      && completeWorkoutResponse?.sessionId === activeWorkoutDraft.sessionId) {
      useAppReviewStore.getState().queue(user.uid, completeWorkoutResponse.sessionId);
    }
  }, [user?.uid, activeWorkoutDraft?.uid, activeWorkoutDraft?.status, activeWorkoutDraft?.sessionId, completeWorkoutResponse?.sessionId]);
  const healthExport = useAppleHealthExportStore((state) =>
    user && completeWorkoutResponse
      ? state.jobs[appleHealthExportKey(user.uid, completeWorkoutResponse.sessionId)]
      : undefined,
  );
  const calories = useWorkoutCalories(user?.uid, completeWorkoutResponse?.sessionId);
  const [workoutPhotoUri, setWorkoutPhotoUri] = useState<string | null>(null);
  const [isOpeningCamera, setIsOpeningCamera] = useState(false);
  const [isPublishingWorkout, setIsPublishingWorkout] = useState(false);

  const [isShareSheetOpen, setIsShareSheetOpen] = useState(false);
  const sharingWorkout = useRef(false);
  const canShareWorkout =
    !!activeWorkoutDraft && activeWorkoutDraft.sessionId === completeWorkoutResponse?.sessionId;
  const workoutLink = buildSharedWorkoutUrl(completeWorkoutResponse?.sessionId);

  const shareCardData = useMemo(() => {
    if (!activeWorkoutDraft || !completeWorkoutResponse || !user) return null;
    return buildWorkoutShareCard({
      name: activeWorkoutDraft.name,
      durationSeconds: duration,
      displayDate: completeWorkoutResponse.workoutLocalDisplayDate,
      displayTime: completeWorkoutResponse.workoutLocalDisplayTime,
      exercises: activeWorkoutDraft.exercises,
      newRecords: completeWorkoutResponse.newRecords,
      week: user.isPracticeWeek
        ? { kind: "practice" }
        : {
            kind: "official",
            activeDays: completeWorkoutResponse.activeDaysThisWeek,
            targetDays: completeWorkoutResponse.weeklyTargetDays,
            streakWeeks: completeWorkoutResponse.streakWeeks,
            weekId: completeWorkoutResponse.weekId,
          },
      username: user.username,
    });
  }, [activeWorkoutDraft, completeWorkoutResponse, duration, user]);

  const handleOpenShareSheet = () => {
    if (!canShareWorkout || !workoutLink || !shareCardData || isPublishingWorkout) return;
    setIsShareSheetOpen(true);
  };

  /** The original text share, now one of the two options in the share sheet. */
  const handleShareWorkoutText = async (anchorView: View | null) => {
    if (!activeWorkoutDraft || !canShareWorkout || !workoutLink || sharingWorkout.current || isPublishingWorkout) return;
    sharingWorkout.current = true;
    try {
      const message = formatWorkoutShareMessage({
        name: activeWorkoutDraft.name,
        durationSeconds: duration,
        displayDate: completeWorkoutResponse?.workoutLocalDisplayDate,
        displayTime: completeWorkoutResponse?.workoutLocalDisplayTime,
        exercises: activeWorkoutDraft.exercises,
        link: workoutLink,
      });
      const anchor = Platform.OS === "ios" ? findNodeHandle(anchorView) : null;
      await Share.share(
        { message, ...(Platform.OS === "ios" && workoutPhotoUri ? { url: workoutPhotoUri } : {}) },
        { dialogTitle: "Share workout", ...(anchor ? { anchor } : {}) },
      );
      // Closing the share sheet doesn't reliably indicate delivery. Keep the
      // completed workout and photo available regardless of the share result.
    } catch {
      Alert.alert("Unable to share workout", "We couldn’t open sharing. Please try again.");
    } finally {
      sharingWorkout.current = false;
    }
  };

  const uid = user?.uid;
  const isPracticeWeek = user?.isPracticeWeek;

  const { data: userStats } = useQuery({
    queryKey: ["user-stats", uid],
    queryFn: fetchUserStats,
    params: { uid: uid ?? "" },
    enabled: !!uid,
  });

  const scrollRef = useRef<ScrollView>(null);
  const { trackScrollOffset, getCurrentScrollOffset } = useTourScrollOffset();
  const tourSteps = useMemo(() => getWorkoutCompleteSteps(Boolean(isPracticeWeek)), [isPracticeWeek]);

  // Called before the early returns below, because hooks must run on every render.
  useFirstVisitTour(TOUR_IDS.workoutComplete, tourSteps, {
    enabled: Boolean(completeWorkoutResponse && user) && !isOpeningCamera,
    scrollRef,
    getCurrentScrollOffset,
  });

  const durationStr = useMemo(() => {
    if (!duration) return "00:00:00";
    const breakdown = breakdownSeconds(duration);
    const { minutes, hours, seconds } = breakdown;
    return `${hours < 10 ? "0" : ""}${hours}:${minutes < 10 ? "0" : ""}${minutes}:${seconds < 10 ? "0" : ""}${seconds}`;
  }, [duration]);

  const getExerciseMetricText = (type: ExerciseMetricType) => {
    switch (type) {
      case "weight_reps":
        return "set";
      case "reps_only":
      case "duration":
        return "round";
      case "distance":
        return "attempt";

      default:
        return "set";
    }
  };

  const handleTakeWorkoutPhoto = async () => {
    if (isOpeningCamera) return;

    try {
      setIsOpeningCamera(true);

      const permissionResult = await ImagePicker.requestCameraPermissionsAsync();

      if (!permissionResult.granted) {
        Alert.alert(
          "Camera access needed",
          "BuiltMode needs camera access so you can add a post-workout photo to your completed workout.",
          [
            { text: "Cancel", style: "cancel" },
            { text: "Open Settings", onPress: () => Linking.openSettings() },
          ],
        );
        return;
      }

      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ["images"],
        cameraType: ImagePicker.CameraType.front,
        allowsEditing: true,
        aspect: [4, 5],
        quality: 0.85,
      });

      if (!result.canceled) {
        setWorkoutPhotoUri(result.assets[0]?.uri ?? null);
      }
    } catch (error) {
      console.error("Error taking workout photo", error);
      Alert.alert("Photo failed", "We couldn't open the camera. Please try again.");
    } finally {
      setIsOpeningCamera(false);
    }
  };

  const handleRemoveWorkoutPhoto = () => {
    setWorkoutPhotoUri(null);
  };

  const handleShareToFeed = async () => {
    if (sharingWorkout.current || isPublishingWorkout) return;
    if (!completeWorkoutResponse?.sessionId) {
      console.warn("Cannot publish workout to feed. No session id provided.");
      return;
    }
    setIsPublishingWorkout(true);
    try {
      let convertedUrl = null;
      if (workoutPhotoUri) {
        convertedUrl =
          (await uploadImageAsync(workoutPhotoUri, `workouts/${uid}_${completeWorkoutResponse.sessionId}`)) ??
          null;

        if (!convertedUrl) {
          console.warn("Avatar upload failed; creating profile without avatar");
        }
      }
      const result = await publishCompletedWorkoutToFeed(completeWorkoutResponse.sessionId, convertedUrl, null);
      if (result.feedStatus !== "published") {
        console.error("Error publishing workout to feed.");
        return;
      }

      clearWorkout();
      router.replace("/(protected)/(tabs)/(feed)/feed");
    } catch (error) {
      console.error("Error publishing workout to feed.", error);
      Alert.alert("Share failed", "We couldn't publish this workout. Please try again.");
    } finally {
      setIsPublishingWorkout(false);
    }
  };

  const isTrainingTargetMet =
    (completeWorkoutResponse?.activeDaysThisWeek ?? 0) >= (completeWorkoutResponse?.weeklyTargetDays ?? 0);

  if (!completeWorkoutResponse) return <Redirect href={"/(protected)/(tabs)/(workout)/log"} />;

  if (!user) return null;

  return (
    <ScrollView
      ref={scrollRef}
      contentContainerStyle={{ flexGrow: 1 }}
      showsVerticalScrollIndicator={false}
      style={{ backgroundColor: Colors.background.primary }}
      onScroll={(event) => trackScrollOffset(event.nativeEvent.contentOffset.y)}
      scrollEventThrottle={16}
    >
      <ThemedView style={styles.container}>
        <View style={{ gap: 8, paddingBottom: 32 }}>
          <ThemedText type="title" style={{ textAlign: "center" }}>
            Workout Complete
          </ThemedText>
          <ThemedText style={[styles.subtitle, { textAlign: "center" }]}>SESSION LOGGED.</ThemedText>
          {user?.uid && activeWorkoutDraft?.uid === user.uid && canShareWorkout && (
            <WorkoutMilestoneAnnouncements uid={user.uid} sessionId={completeWorkoutResponse.sessionId} />
          )}
          {isHealthExportPlatform() && healthExport ? (
            <View style={{ alignItems: "center", gap: 8 }}>
              <ThemedText style={{ fontSize: 12, color: Colors.text.secondary, textAlign: "center" }}>
                {healthExport.status === "saved"
                  ? `Saved to ${getHealthAppName()}`
                  : healthExport.status === "pending" || healthExport.status === "saving"
                    ? `Saving to ${getHealthAppName()}...`
                    : (healthExport.message ?? `${getHealthAppName()} export needs attention.`)}
              </ThemedText>
              {healthExport.status === "failed" || healthExport.status === "blocked" ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Retry ${getHealthAppName()} export`}
                  onPress={() => retryAppleHealthExport(user.uid, completeWorkoutResponse.sessionId)}
                >
                  <ThemedText style={{ color: Colors.accent.primary, padding: 12 }}>Retry</ThemedText>
                </Pressable>
              ) : null}
            </View>
          ) : null}
        </View>

        <View>
          <View style={styles.timeInfoContainer}>
            <ThemedText style={styles.duration}>{durationStr}</ThemedText>
            <ThemedText style={[styles.subtitle, { textAlign: "center" }]}>DURATION</ThemedText>
            {calories ? (
              <View style={styles.caloriesRow}>
                <MaterialCommunityIcons name="fire" size={20} color={Colors.gray} />
                {/* Watches estimate calories, so they are shown as approximate. */}
                <ThemedText style={styles.calories}>~{calories.calories} ACTIVE CAL</ThemedText>
              </View>
            ) : null}
            {calories?.sourceName ? (
              <ThemedText style={styles.caloriesSource}>From {calories.sourceName}</ThemedText>
            ) : null}
          </View>
        </View>

        <NewRecordsSection newRecords={completeWorkoutResponse.newRecords} />

        <View style={styles.section}>
          <ThemedText style={styles.subtitle}>{isPracticeWeek ? "PRACTICE WEEK" : "MODE SCORE"}</ThemedText>
          <TourTarget id={WORKOUT_COMPLETE_TOUR_TARGETS.score} style={styles.cardTourTarget}>
            {isPracticeWeek ? (
              <View style={styles.modeScoreContainer}>
                <ThemedText
                  style={{
                    fontFamily: Typography.family.primary.bold,
                    fontSize: 20,
                    lineHeight: 28,
                    letterSpacing: -0.5,
                  }}
                >
                  Official tracking starts soon
                </ThemedText>
                <ThemedText
                  style={{
                    fontSize: 14,
                    lineHeight: 22.8,
                    color: Colors.gray,
                  }}
                >
                  This workout is saved, but it won&apos;t affect your Mode Score or Week Streak yet.
                </ThemedText>
                <ThemedText
                  style={{
                    fontSize: 12,
                    lineHeight: 16,
                    color: Colors.icon,
                  }}
                >
                  Your first official week begins Monday at 4:00 AM.
                </ThemedText>
              </View>
            ) : (
              <View style={styles.modeScoreContainer}>
                <View
                  style={{
                    justifyContent: "space-between",
                    flexDirection: "row",
                    alignItems: "center",
                  }}
                >
                  <ThemedText style={styles.modeScoreText}>{completeWorkoutResponse.modeScore ?? 0}</ThemedText>
                  {completeWorkoutResponse.modeScoreDifference ? (
                    <ThemedText
                      style={{
                        fontFamily: Typography.family.secondary.semibold,
                        fontSize: 14,
                        color: Colors.accent.primary,
                      }}
                    >
                      {completeWorkoutResponse.modeScoreDifference >= 1 ? "+" : "-"}
                      {Math.abs(completeWorkoutResponse.modeScoreDifference)} today
                    </ThemedText>
                  ) : (
                    <></>
                  )}
                </View>

                <ThemedText style={styles.modeScoreInfoText}>Based on recent activity and adherence.</ThemedText>
              </View>
            )}
          </TourTarget>
        </View>
        <View style={styles.section}>
          <ThemedText style={styles.subtitle}>{isPracticeWeek ? "PREPARATION" : "WEEK PROGRESS"}</ThemedText>
          <TourTarget id={WORKOUT_COMPLETE_TOUR_TARGETS.weekProgress} style={styles.cardTourTarget}>
            {isPracticeWeek ? (
              <View style={styles.modeScoreContainer}>
                <View
                  style={{
                    borderBottomColor: Colors.inputBorder,
                    borderBottomWidth: 1,
                    flexDirection: "row",
                    justifyContent: "space-between",
                    paddingBottom: 10,
                  }}
                >
                  <View>
                    <ThemedText
                      style={{
                        fontFamily: Typography.family.primary.semibold,
                        fontSize: 12,
                        lineHeight: 16,
                        letterSpacing: 0.6,
                        color: Colors.icon,
                        marginBottom: 5,
                      }}
                    >
                      TOTAL WORKOUTS
                    </ThemedText>
                    <ThemedText
                      style={{
                        fontFamily: Typography.family.secondary.bold,
                        fontSize: 30,
                        lineHeight: 36,
                      }}
                    >
                      {userStats?.totalWorkoutsLogged ?? 0}
                    </ThemedText>
                  </View>

                  <View
                    style={{
                      height: 50,
                      width: 1,
                      backgroundColor: Colors.inputBorder,
                    }}
                  />

                  <View>
                    <ThemedText
                      style={{
                        fontFamily: Typography.family.primary.semibold,
                        fontSize: 12,
                        lineHeight: 16,
                        letterSpacing: 0.6,
                        color: Colors.icon,
                        marginBottom: 5,
                      }}
                    >
                      OFFICIAL START
                    </ThemedText>
                    <ThemedText
                      style={{
                        fontFamily: Typography.family.secondary.bold,
                        fontSize: 30,
                        lineHeight: 36,
                      }}
                    >
                      Monday
                    </ThemedText>
                  </View>
                </View>
                <ThemedText
                  style={{
                    fontSize: 12,
                    lineHeight: 16,
                    color: Colors.icon,
                    textAlign: "center",
                  }}
                >
                  Build rhythm before the standard begins.
                </ThemedText>
              </View>
            ) : (
              <View style={[styles.modeScoreContainer, isTrainingTargetMet ? styles.targetMet : null]}>
                <View
                  style={{
                    flexDirection: "row",
                    justifyContent: "space-between",
                    alignItems: "center",
                  }}
                >
                  <ThemedText style={styles.progressText}>
                    <ThemedText
                      style={[styles.progressText, isTrainingTargetMet ? { color: Colors.accent.primary } : null]}
                    >
                      {completeWorkoutResponse?.activeDaysThisWeek}
                    </ThemedText>
                    /{completeWorkoutResponse?.weeklyTargetDays}
                  </ThemedText>
                  <ThemedText style={styles.daysCompletedText}>DAYS COMPLETED</ThemedText>
                </View>

                {isTrainingTargetMet && (
                  <ThemedText style={{ fontSize: 12, color: Colors.gray }}>
                    You met your standard for the week.
                  </ThemedText>
                )}
                <View style={{ backgroundColor: Colors.background.primary, height: 6, borderRadius: 3 }}>
                  <View
                    style={{
                      backgroundColor: Colors.accent.primary,
                      height: 6,
                      width: `${completeWorkoutResponse.weeklyTargetDays > 0 ? Math.min(100, (completeWorkoutResponse.activeDaysThisWeek / completeWorkoutResponse.weeklyTargetDays) * 100) : 0}%`,
                      borderRadius: 3,
                    }}
                  />
                </View>
                {isTrainingTargetMet && (
                  <ThemedText style={{ fontSize: 12, color: Colors.icon }}>
                    Additional workouts still count toward your history.
                  </ThemedText>
                )}
              </View>
            )}
          </TourTarget>
        </View>
        <WorkoutPledgesSection sessionId={completeWorkoutResponse.sessionId} />

        <View style={styles.section}>
          <ThemedText style={styles.subtitle}>SESSION BREAKDOWN</ThemedText>
          <View style={{ gap: 12 }}>
            {getWorkoutGroups(activeWorkoutDraft?.exercises ?? []).map((group) => {
              const rows = group.exercises.map((exercise, index) => (
                <View key={exercise.id} style={styles.exerciseContainer}>
                  <View style={styles.listNumContainer}>
                    <ThemedText style={styles.listNumText}>{group.kind === "superset" ? `${group.label}${index + 1}`
                      : (activeWorkoutDraft?.exercises.findIndex((item) => item.id === exercise.id) ?? 0) + 1}</ThemedText>
                  </View>
                  <View style={{ flex: 1 }}>
                    <ThemedText style={styles.exerciseName}>{exercise.name}</ThemedText>
                    <ThemedText style={styles.exerciseSet}>
                      {exercise.metricType === "completion"
                        ? "Completed"
                        : `${exercise.sets.length} ${group.kind === "superset" ? "set" : getExerciseMetricText(exercise.metricType)}${exercise.sets.length > 1 ? "s" : ""}`}
                    </ThemedText>
                  </View>
                </View>
              ));
              return group.kind === "superset"
                ? <SupersetSummary key={group.id} label={group.label} rounds={group.exercises[0].sets.length}>{rows}</SupersetSummary>
                : <View key={group.id}>{rows}</View>;
            })}
          </View>
        </View>

        <View style={styles.section}>
          <ThemedText style={styles.subtitle}>POST-WORKOUT PHOTO</ThemedText>
          <TourTarget id={WORKOUT_COMPLETE_TOUR_TARGETS.photo} style={styles.cardTourTarget}>
            <View style={styles.photoCard}>
              {workoutPhotoUri ? (
                <>
                  <Image source={{ uri: workoutPhotoUri }} style={styles.workoutPhotoPreview} />
                  <View style={styles.photoActions}>
                    <Pressable
                      accessibilityRole="button"
                      onPress={handleTakeWorkoutPhoto}
                      style={styles.secondaryPhotoButton}
                    >
                      <ThemedText style={styles.secondaryPhotoButtonText}>RETAKE</ThemedText>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      onPress={handleRemoveWorkoutPhoto}
                      style={styles.secondaryPhotoButton}
                    >
                      <ThemedText style={styles.secondaryPhotoButtonText}>REMOVE</ThemedText>
                    </Pressable>
                  </View>
                </>
              ) : (
                <>
                  <View style={styles.photoEmptyState}>
                    <ThemedText style={styles.photoEmptyTitle}>Show the work.</ThemedText>
                    <ThemedText style={styles.photoEmptyText}>
                      Add an optional photo to appear with this completed workout in the feed.
                    </ThemedText>
                  </View>
                  <ThemedButton
                    title={isOpeningCamera ? "OPENING CAMERA..." : "TAKE PHOTO"}
                    onPress={handleTakeWorkoutPhoto}
                  />
                </>
              )}
            </View>
          </TourTarget>
        </View>

        {isPracticeWeek ? (
          <ThemedText
            style={{
              color: Colors.icon,
              fontSize: 12,
              textAlign: "center",
              marginBottom: 24,
            }}
          >
            Practice logged. Keep building.
          </ThemedText>
        ) : (
          <ThemedText
            style={{
              color: Colors.icon,
              fontSize: 12,
              textAlign: "center",
              marginBottom: 24,
            }}
          >
            {isTrainingTargetMet
              ? "Great Work!"
              : completeWorkoutResponse.modeScoreDifference > -1
                ? "Keep showing up."
                : "Stay consistent."}
          </ThemedText>
        )}

        <View style={styles.footContainer}>
          <TourTarget id={WORKOUT_COMPLETE_TOUR_TARGETS.shareWorkout} style={styles.buttonTourTarget}>
            <ThemedButton
              title="SHARE WORKOUT"
              accessibilityLabel="Share workout"
              onPress={handleOpenShareSheet}
              disabled={!canShareWorkout || !shareCardData || isPublishingWorkout}
              style={styles.shareWorkoutButton}
              textStyle={{ color: Colors.accent.primary }}
            />
          </TourTarget>
          <TourTarget id={WORKOUT_COMPLETE_TOUR_TARGETS.shareToFeed} style={styles.buttonTourTarget}>
            <ThemedButton
              title="SHARE TO FEED"
              onPress={handleShareToFeed}
              isLoading={isPublishingWorkout}
              disabled={isPublishingWorkout || isShareSheetOpen}
            />
          </TourTarget>
        </View>
      </ThemedView>
      {isShareSheetOpen && shareCardData && workoutLink ? (
        <ShareWorkoutSheet
          data={shareCardData}
          link={workoutLink}
          photoUri={workoutPhotoUri}
          onShareText={handleShareWorkoutText}
          onClose={() => setIsShareSheetOpen(false)}
        />
      ) : null}
    </ScrollView>
  );
};

// Workout Complete is a native full-screen modal, so it needs its own tour overlay and
// its own bottom sheet provider. Sheets from the app root would open behind it on iOS.
const WorkoutCompleteScreen = () => (
  <ModalScreenTourProvider>
    <BottomSheetModalProvider>
      <WorkoutComplete />
    </BottomSheetModalProvider>
  </ModalScreenTourProvider>
);

export default WorkoutCompleteScreen;

const styles = StyleSheet.create({
  container: {
    paddingTop: 74,
    flex: 1,
  },
  subtitle: {
    fontSize: 12,
    fontFamily: Typography.family.primary.semibold,
    letterSpacing: 1.8,
    color: Colors.icon,
  },
  // Border radius here shapes the tour spotlight to match the wrapped card or button.
  cardTourTarget: {
    borderRadius: 16,
  },

  buttonTourTarget: {
    borderRadius: Border.radius.md,
  },

  section: {
    flex: 1,
    paddingVertical: 32,
    paddingHorizontal: 24,
    gap: 16,
  },
  timeInfoContainer: {
    borderBottomWidth: 1,
    borderBottomColor: Colors.background.secondary,
    paddingBottom: 32,
  },
  duration: {
    fontFamily: Typography.family.secondary.semibold,
    fontSize: 60,
    textAlign: "center",
  },
  caloriesRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    marginTop: 16,
  },
  calories: {
    fontFamily: Typography.family.secondary.semibold,
    fontSize: 20,
    lineHeight: 28,
  },
  caloriesSource: {
    fontSize: 12,
    color: Colors.text.secondary,
    textAlign: "center",
  },
  modeScoreContainer: {
    backgroundColor: Colors.background.secondary,
    borderColor: Colors.cardBorder,
    borderWidth: 1,
    borderRadius: 16,
    padding: 24,
    gap: 12,
  },
  modeScoreText: {
    fontFamily: Typography.family.secondary.semibold,
    fontSize: 48,
  },
  modeScoreInfoText: {
    fontSize: 12,
    color: Colors.icon,
  },
  progressText: {
    fontFamily: Typography.family.secondary.semibold,
    fontSize: 24,
  },
  daysCompletedText: {
    fontSize: 12,
    color: Colors.icon,
    letterSpacing: 0.6,
    fontFamily: Typography.family.primary.semibold,
  },
  exerciseContainer: {
    paddingVertical: 16,
    paddingHorizontal: 20,
    borderColor: Colors.cardBorder,
    borderWidth: 1,
    backgroundColor: Colors.background.secondary,
    borderRadius: 12,
    flexDirection: "row",
    gap: 16,
    alignItems: "center",
  },
  listNumContainer: {
    backgroundColor: "#c6a34a38",
    justifyContent: "center",
    alignItems: "center",
    height: 32,
    width: 32,
    borderRadius: 8,
  },
  listNumText: {
    fontFamily: Typography.family.secondary.regular,
    fontSize: 12,
    color: Colors.accent.primary,
  },
  exerciseName: {
    fontFamily: Typography.family.primary.semibold,
    fontSize: 14,
  },
  exerciseSet: {
    fontFamily: Typography.family.secondary.regular,
    fontSize: 12,
    color: Colors.icon,
    marginTop: 3,
  },

  photoCard: {
    backgroundColor: Colors.background.secondary,
    borderColor: Colors.cardBorder,
    borderWidth: 1,
    borderRadius: 16,
    padding: 16,
    gap: 16,
  },
  photoEmptyState: {
    borderColor: Colors.cardBorder,
    borderWidth: 1,
    borderStyle: "dashed",
    borderRadius: 12,
    padding: 20,
    gap: 6,
    alignItems: "center",
  },
  photoEmptyTitle: {
    fontFamily: Typography.family.primary.semibold,
    fontSize: 16,
  },
  photoEmptyText: {
    color: Colors.icon,
    fontSize: 12,
    lineHeight: 18,
    textAlign: "center",
  },
  workoutPhotoPreview: {
    width: "100%",
    aspectRatio: 4 / 5,
    borderRadius: 12,
    backgroundColor: Colors.background.primary,
  },
  photoActions: {
    flexDirection: "row",
    gap: 12,
  },
  secondaryPhotoButton: {
    flex: 1,
    borderColor: Colors.cardBorder,
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  secondaryPhotoButtonText: {
    fontFamily: Typography.family.primary.semibold,
    fontSize: 12,
    letterSpacing: 1.2,
    color: Colors.accent.primary,
  },
  shareWorkoutButton: {
    backgroundColor: Colors.background.secondary,
    borderWidth: 1,
    borderColor: Colors.inputBorder,
  },
  footContainer: {
    gap: 12,
    // paddingHorizontal: 24,
    // paddingTop: 24,
    padding: 24,
    borderTopColor: Colors.background.secondary,
    borderTopWidth: 1,
  },

  targetMet: {
    borderTopColor: Colors.accent.primary,
    borderTopWidth: 3,
  },
});
