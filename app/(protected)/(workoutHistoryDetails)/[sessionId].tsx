import FeedItemRespectUsersSheet from "@/components/feed/FeedItemRespectUsersSheet";
import { ThemedText } from "@/components/themed-text";
import DropdownMenu, { DropdownMenuOption } from "@/components/ui/DropdownMenu";
import ShareWorkoutSheet from "@/components/workout/ShareWorkoutSheet";
import SupersetSummary from "@/components/workout/SupersetSummary";
import WorkoutHistoryExerciseBreakdown from "@/components/workout/workoutHistory/WorkoutHistoryExerciseBreakdown";
import WorkoutNameSheet from "@/components/workout/WorkoutNameSheet";
import { Border, Colors, Typography } from "@/constants/theme";
import { Workout } from "@/functions/src/types/workout";
import { useRespectFeedPost } from "@/hooks/social/useRespectFeedPost";
import { useQuery } from "@/hooks/useQuery";
import { usePastWorkoutShare } from "@/hooks/workouts/usePastWorkoutShare";
import { useSaveWorkoutTemplate } from "@/hooks/workouts/useSaveWorkoutTemplate";
import { useWorkoutCalories } from "@/hooks/workouts/useWorkoutCalories";
import { buildSharedWorkoutUrl } from "@/lib/utils/appLinks";
import { breakdownSeconds } from "@/lib/utils/conversions";
import { formatWorkoutLocalDate } from "@/lib/utils/date";
import { getExerciseDetailsHref } from "@/lib/utils/exerciseRecordDisplay";
import { formatPastWorkoutDate } from "@/lib/utils/pastWorkoutShare";
import { shareWorkoutText } from "@/lib/utils/shareWorkoutText";
import { firstLetterToUpperCase } from "@/lib/utils/string";
import { getWorkoutGroups } from "@/lib/utils/workoutGroups";
import { getTemplateSaveErrorMessage } from "@/lib/utils/workoutSaveError";
import { getFeedItemRespectInfo } from "@/services/social-service";
import { getWorkoutBySessionId } from "@/services/workout-service";
import { useUserStore } from "@/stores/user-store";
import { useWorkoutStore } from "@/stores/workout-store";
import { FontAwesome, FontAwesome6, MaterialCommunityIcons, MaterialIcons } from "@expo/vector-icons";
import { useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { ActivityIndicator, Alert, FlatList, Image, StyleSheet, TouchableOpacity, View } from "react-native";
import LinearGradient from "react-native-linear-gradient";
import { SafeAreaView } from "react-native-safe-area-context";
import Toast from "react-native-toast-message";

const PRIMARY_GRADIENT_COLOR = "#c6a34a38";
const SECONDARY_GRADIENT_COLOR = Colors.background.primary;

type WorkoutWithPhoto = Workout & {
  photoUrl?: string | null;
};

const WorkoutHistoryDetails = () => {
  const router = useRouter();

  const { user } = useUserStore();
  const queryClient = useQueryClient();

  const { saveWorkoutAsTemplate, setInitialWorkout } = useWorkoutStore();
  const saveTemplateWithConfirmation = useSaveWorkoutTemplate(saveWorkoutAsTemplate, user?.uid);
  const { sessionId } = useLocalSearchParams<{ sessionId: string }>();
  const [isRespectUsersSheetVisible, setIsRespectUsersSheetVisible] = useState(false);

  const [isDropdownOpened, setIsDropdownOpened] = useState<boolean>(false);
  const [isWorkoutNameSheetVisible, setIsWorkoutNameSheetVisible] = useState<boolean>(false);
  const { data, isLoading, error } = useQuery({
    queryKey: ["workout", sessionId],
    queryFn: getWorkoutBySessionId,
    params: { sessionId },
    enabled: !!sessionId,
  });

  // Calories are private to the person who did the workout.
  const isOwnWorkout = !!data && data.uid === user?.uid;
  const completedAtMs = data?.completedAt?.toMillis?.();
  const calories = useWorkoutCalories(
    isOwnWorkout ? data.uid : undefined,
    sessionId,
    completedAtMs && data?.duration
      ? { startedAtMs: completedAtMs - data.duration * 1000, completedAtMs }
      : undefined,
  );

  const feedItemId = useMemo(() => {
    if (!sessionId || !data) return null;
    return `workout_${data.uid}_${sessionId}`;
  }, [sessionId, data]);

  const { toggleRespect, isPending: isPendingRespectFeedItemAction } = useRespectFeedPost(feedItemId, user?.uid);

  const { data: respectedInfo } = useQuery({
    queryKey: ["feed-items-respected-info", feedItemId],
    queryFn: getFeedItemRespectInfo,
    params: { uid: user?.uid ?? "", feedItemId: feedItemId ?? "" },
    enabled: !!feedItemId && !!user?.uid,
  });

  const workoutPhotoUrl = (data as WorkoutWithPhoto | undefined)?.photoUrl ?? null;

  const workoutShare = usePastWorkoutShare(data, user?.username);
  const workoutLink = buildSharedWorkoutUrl(sessionId);
  // The link only opens completed workouts.
  const canShare = isOwnWorkout && data.status === "completed" && !!workoutLink;

  const handleShareText = async (anchorView: View | null) => {
    if (!data || !workoutLink) return;
    await shareWorkoutText({
      name: data.name,
      durationSeconds: data.duration,
      displayDate: formatPastWorkoutDate(data.workoutLocalDisplayDate, data.workoutLocalDate),
      displayTime: data.workoutLocalDisplayTime,
      exercises: data.exercises,
      link: workoutLink,
      anchorView,
    });
  };

  const dropDownOptions: DropdownMenuOption[] = [
    {
      onSelect: () => data && handleCopyPress(data),
      text: "Copy Workout",
      icon: <MaterialIcons name="content-copy" size={20} color={Colors.gray} />,
    },
    ...(canShare
      ? [
          {
            onSelect: () => void workoutShare.open(),
            text: "Share Workout",
            icon: <MaterialIcons name="ios-share" size={20} color={Colors.gray} />,
            disabled: workoutShare.isPreparing,
          },
        ]
      : []),
    {
      onSelect: () => setIsWorkoutNameSheetVisible(true),
      text: "Save As Template",
      icon: <MaterialIcons name="save" size={20} color={Colors.gray} />,
      disabled: !data,
    },
  ];

  const workoutName = () => {
    return data?.name === "" ? `${firstLetterToUpperCase(data?.workoutType ?? "")} Workout` : data?.name;
  };

  const dateInfo = () => {
    return data?.workoutLocalDisplayTime &&
      data.workoutLocalDate &&
      data.workoutTimezone &&
      data.workoutLocalDisplayDate
      ? `${data.workoutLocalDisplayDate.split(",")[0]} • ${formatWorkoutLocalDate(data.workoutLocalDate)} • ${data.workoutLocalDisplayTime}`
      : "";
  };

  const durationTime = () => {
    const { hours, minutes, seconds } = breakdownSeconds(data?.duration ?? 0);

    if (hours > 0) {
      return `${hours}:${minutes < 10 ? "0" : ""}${minutes}:${seconds < 10 ? "0" : ""}${seconds}`;
    }

    return `${minutes < 10 ? "0" : ""}${minutes}:${seconds < 10 ? "0" : ""}${seconds}`;
  };

  const workoutType = () => {
    return data?.workoutType ? firstLetterToUpperCase(data.workoutType) : "";
  };

  const showToast = (message: string, actionText?: string, action?: () => void) => {
    Toast.show({
      type: "success",
      text1: message,
      props: { action, actionText: actionText },
    });
  };

  async function handleSaveAsTemplate(name?: string) {
    try {
      if (!data) return;
      const template = await saveTemplateWithConfirmation({
        ...data,
        name: name ?? data.name ?? "Workout",
      });
      if (template === null) return;
      if (!template) {
        ErrorAlert(name);
        return;
      }
      queryClient.invalidateQueries({ queryKey: ["templates", user?.uid ?? ""] });
      showToast("Workout saved as template", "View", () =>
        router.push("/(protected)/(tabs)/(workout)/viewTemplates"),
      );
    } catch (error) {
      console.error("Error saving workout as template: ", error);
      ErrorAlert(name, error);
    }
  }

  const handleCopyPress = (workout: Workout) => {
    setInitialWorkout({
      name: workout.name ?? "",
      exercises: workout.exercises.map(({ notes, ...exercise }) =>
        user?.uid === workout.uid && notes ? { ...exercise, notes } : exercise,
      ),
      workoutType: workout.workoutType ?? "other",
      notes: user?.uid === workout.uid ? workout.notes : undefined,
    });

    router.push("/(protected)/(tabs)/(workout)/buildWorkout");
    showToast("Workout copied");
  };

  const handleBack = () => {
    router.back();
  };

  function ErrorAlert(name?: string, error?: unknown) {
    return Alert.alert("Unable to save template", getTemplateSaveErrorMessage(error), [
      { text: "Try again", onPress: () => handleSaveAsTemplate(name) },
      {
        text: "Close",
        style: "destructive",
      },
    ]);
  }

  const handleRespectPress = async (count: number) => {
    if (!feedItemId) return;

    if (isPostOwner) {
      if (!count) return;
      setIsRespectUsersSheetVisible(true);
      return;
    }

    await toggleRespect();
  };

  const renderPostActions = () => {
    if (!respectedInfo) return null;
    return (
      <View style={styles.postActionContainer}>
        <TouchableOpacity
          style={{
            backgroundColor: respectedInfo.isRespected ? "#C6A34A14" : Colors.background.secondary,
            borderColor: respectedInfo.isRespected ? Colors.accent.primary : Colors.cardBorder,
            borderWidth: 1,
            borderRadius: Border.radius.md,
            paddingVertical: 10,
            paddingHorizontal: 16,
            justifyContent: "center",
            alignItems: "center",
            alignSelf: "flex-start",
            flexDirection: "row",
            gap: 5,
          }}
          onPress={() => handleRespectPress(respectedInfo.respectCount)}
          disabled={
            !feedItemId ||
            (!isPostOwner && (!user?.uid || isPendingRespectFeedItemAction)) ||
            (isPostOwner && !respectedInfo.respectCount)
          }
          accessibilityRole="button"
          accessibilityLabel={
            isPostOwner
              ? `View ${respectedInfo.respectCount ?? 0} people who respected this post`
              : respectedInfo.isRespected
                ? "Remove respect from this post"
                : "Respect this post"
          }
        >
          <FontAwesome6
            name="hand-fist"
            size={14}
            color={respectedInfo.isRespected ? Colors.accent.primary : Colors.icon}
          />
          <ThemedText style={{ fontFamily: Typography.family.primary.semibold, fontSize: 14 }}>Respect</ThemedText>
          <ThemedText
            style={{ fontFamily: Typography.family.secondary.semibold, fontSize: 14, color: Colors.icon }}
          >
            {respectedInfo.respectCount ? respectedInfo.respectCount : null}
          </ThemedText>
        </TouchableOpacity>
      </View>
    );
  };

  const renderWorkoutOverview = () => {
    if (!data) return null;

    return (
      <>
        <View style={styles.workoutInfoContainer}>
          <ThemedText style={styles.workoutName}>{workoutName()}</ThemedText>
          <ThemedText style={styles.workoutDateText}>{dateInfo()}</ThemedText>
          <ThemedText style={styles.workoutDateText}>{`(${data.workoutTimezone})`}</ThemedText>
          <View style={styles.moreInfoContainer}>
            <View style={styles.moreInfoItem}>
              <MaterialCommunityIcons name="clock" size={14} color={Colors.gray} />
              <ThemedText style={styles.workoutMoreInfoText}>{durationTime()}</ThemedText>
            </View>

            {calories ? (
              <>
                <View style={styles.separator} />
                <View style={styles.moreInfoItem}>
                  <MaterialCommunityIcons name="fire" size={14} color={Colors.gray} />
                  <ThemedText style={styles.workoutMoreInfoText}>~{calories.calories} active cal</ThemedText>
                </View>
              </>
            ) : null}

            <View style={styles.separator} />
            <ThemedText style={styles.workoutMoreInfoText}>{workoutType()}</ThemedText>
            <View style={styles.separator} />
            <ThemedText style={styles.workoutMoreInfoText}>
              {data.exercises.length} exercise{data.exercises.length > 1 ? "s" : ""}
            </ThemedText>
          </View>
        </View>

        {workoutPhotoUrl ? (
          <View style={styles.workoutPhotoSection}>
            <View style={styles.workoutPhotoHeader}>
              <View style={styles.workoutPhotoTitleRow}>
                <FontAwesome6 name="camera" size={11} color={Colors.accent.primary} />
                <ThemedText style={styles.workoutPhotoTitle}>POST-WORKOUT PHOTO</ThemedText>
              </View>
              <ThemedText style={styles.workoutPhotoMeta}>SESSION MEDIA</ThemedText>
            </View>

            <View style={styles.workoutPhotoFrame}>
              <Image source={{ uri: workoutPhotoUrl }} style={styles.workoutPhotoImage} resizeMode="cover" />

              <LinearGradient
                pointerEvents="none"
                colors={["transparent", "rgba(0,0,0,0.32)", "rgba(0,0,0,0.82)"]}
                locations={[0, 0.52, 1]}
                start={{ x: 0.5, y: 0 }}
                end={{ x: 0.5, y: 1 }}
                style={styles.workoutPhotoGradient}
              />

              <View style={styles.workoutPhotoOverlay}>
                <ThemedText style={styles.workoutPhotoOverlayTitle}>{workoutName()}</ThemedText>
                <ThemedText style={styles.workoutPhotoOverlaySubtitle}>{dateInfo()}</ThemedText>
              </View>
            </View>
          </View>
        ) : null}

        {data.notes && isPostOwner && (
          <View style={styles.notesOuterContainer}>
            <View style={styles.notesContainer}>
              <View style={styles.notesHeaderContainer}>
                <FontAwesome name="sticky-note" size={12} color={Colors.icon} />
                <ThemedText style={styles.notesTitle}>WORKOUT NOTES</ThemedText>
              </View>
              <ThemedText style={styles.notesText}>{data.notes}</ThemedText>
            </View>
          </View>
        )}

        <View style={styles.sessionLogHeaderContainer}>
          <LinearGradient
            colors={[SECONDARY_GRADIENT_COLOR, PRIMARY_GRADIENT_COLOR]}
            start={{ x: 1.0, y: 0.5 }}
            end={{ x: 0.0, y: 0.5 }}
            style={styles.titleUnderline}
          />
          <ThemedText style={styles.sessionLogTitle}>SESSION LOG</ThemedText>
          <LinearGradient
            colors={[PRIMARY_GRADIENT_COLOR, SECONDARY_GRADIENT_COLOR]}
            start={{ x: 1.0, y: 0.5 }}
            end={{ x: 0.0, y: 0.5 }}
            style={styles.titleUnderline}
          />
        </View>
      </>
    );
  };

  const isPostOwner = user?.uid === data?.uid;
  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      {isDropdownOpened && (
        <View
          style={{
            backgroundColor: Colors.background.primary,
            opacity: 0.8,
            position: "absolute",
            top: 0,
            bottom: 0,
            left: 0,
            right: 0,
            zIndex: 100,
          }}
        />
      )}
      {/* HEADER */}
      <View style={styles.header}>
        <TouchableOpacity style={styles.iconContainer} onPress={handleBack} testID="workout-details-back-button">
          <FontAwesome6 name="arrow-left" size={14} color={Colors.gray} />
        </TouchableOpacity>

        <ThemedText style={styles.headerText}>WORKOUT</ThemedText>
        <DropdownMenu
          onOpen={() => setIsDropdownOpened(true)}
          onClose={() => setIsDropdownOpened(false)}
          renderTriggerItem={
            workoutShare.isPreparing ? (
              <ActivityIndicator
                size="small"
                color={Colors.icon}
                accessibilityLabel="Preparing workout to share"
              />
            ) : (
              <MaterialIcons name="more-horiz" size={22} color={Colors.icon} />
            )
          }
          options={dropDownOptions}
          menuTriggerStyle={styles.iconContainer}
        />
      </View>
      {isLoading ? (
        <View style={styles.centerState}>
          <ActivityIndicator />
        </View>
      ) : error ? (
        <View style={styles.messageContainer}>
          <ThemedText>Something went wrong loading workout.</ThemedText>
        </View>
      ) : !data ? (
        <View style={styles.messageContainer}>
          <ThemedText>Workout not found.</ThemedText>
        </View>
      ) : (
        <FlatList
          style={styles.contentList}
          data={getWorkoutGroups(data.exercises)}
          showsVerticalScrollIndicator={false}
          ListHeaderComponent={renderWorkoutOverview}
          renderItem={({ item: group }) => {
            const rows = group.exercises.map((exercise, index) => {
              // PRs are private, so only your own workouts link to them.
              const exerciseHref = isPostOwner ? getExerciseDetailsHref(exercise) : null;
              return (
                <View key={exercise.id} style={styles.exerciseItemContainer}>
                  <WorkoutHistoryExerciseBreakdown
                    showNotes={isPostOwner}
                    exercise={exercise}
                    supersetLabel={group.kind === "superset" ? `${group.label}${index + 1}` : undefined}
                    onPressName={exerciseHref ? () => router.push(exerciseHref) : undefined}
                  />
                </View>
              );
            });
            return group.kind === "superset" ? (
              <SupersetSummary
                label={group.label}
                rounds={group.exercises[0].sets.length}
                restSeconds={group.exercises[0].supersetRestSeconds}
              >
                {rows}
              </SupersetSummary>
            ) : (
              <View>{rows}</View>
            );
          }}
          keyExtractor={(group) => group.id}
          ItemSeparatorComponent={() => <View style={styles.exerciseSeparator} />}
          contentContainerStyle={styles.listContentContainer}
          ListFooterComponent={renderPostActions}
        />
      )}
      {isWorkoutNameSheetVisible && (
        <WorkoutNameSheet
          title="Name Template"
          onClose={() => setIsWorkoutNameSheetVisible(false)}
          onSave={(name) => handleSaveAsTemplate(name)}
        />
      )}
      {workoutShare.share && workoutLink && (
        <ShareWorkoutSheet
          data={workoutShare.share.data}
          link={workoutLink}
          photoUri={workoutShare.share.photoUri}
          onShareText={handleShareText}
          onClose={workoutShare.close}
        />
      )}
      {feedItemId && isRespectUsersSheetVisible && (
        <FeedItemRespectUsersSheet
          feedItemId={feedItemId}
          respectTotalCount={respectedInfo?.respectCount ?? 0}
          onClose={() => setIsRespectUsersSheetVisible(false)}
        />
      )}
    </SafeAreaView>
  );
};

export default WorkoutHistoryDetails;

const styles = StyleSheet.create({
  container: {
    backgroundColor: Colors.background.primary,
    flex: 1,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingHorizontal: 24,
    borderBottomWidth: 1,
    borderBottomColor: "#15181c49",
    alignItems: "center",
    height: 65,
  },
  headerText: {
    fontSize: 16,
    lineHeight: 24,
    letterSpacing: 0.4,
    fontFamily: Typography.family.primary.semibold,
  },
  iconContainer: {
    width: 40,
    height: 40,
    backgroundColor: Colors.background.secondary,
    borderColor: Colors.cardBorder,
    borderWidth: 1,
    borderRadius: Border.radius.md,
    justifyContent: "center",
    alignItems: "center",
  },
  contentList: {
    flex: 1,
  },
  listContentContainer: {
    paddingBottom: 24,
  },
  workoutInfoContainer: {
    paddingHorizontal: 24,
    marginTop: 24,
    gap: 8,
    borderBottomColor: Colors.cardBorder,
    borderBottomWidth: 1,
    paddingBottom: 20,
  },
  workoutName: {
    fontFamily: Typography.family.primary.bold,
  },
  workoutDateText: {
    fontFamily: Typography.family.secondary.regular,
    fontSize: 12,
    color: Colors.icon,
  },
  moreInfoContainer: {
    flexDirection: "row",
    gap: 12,
    alignItems: "center",
    flexWrap: "wrap",
  },
  moreInfoItem: {
    flexDirection: "row",
    gap: 5,
    alignItems: "center",
  },
  workoutMoreInfoText: {
    fontFamily: Typography.family.primary.medium,
    color: Colors.gray,
    fontSize: 12,
  },
  separator: {
    height: 11,
    width: 1,
    borderRadius: 9999,
    backgroundColor: Colors.inputBorder,
  },
  workoutPhotoSection: {
    paddingHorizontal: 24,
    paddingTop: 20,
    paddingBottom: 22,
    borderBottomColor: Colors.cardBorder,
    borderBottomWidth: 1,
  },
  workoutPhotoHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 10,
  },
  workoutPhotoTitleRow: {
    flexDirection: "row",
    gap: 8,
    alignItems: "center",
  },
  workoutPhotoTitle: {
    color: Colors.icon,
    fontSize: 10,
    letterSpacing: 1.1,
    fontFamily: Typography.family.primary.bold,
  },
  workoutPhotoMeta: {
    color: Colors.gray,
    fontSize: 9,
    letterSpacing: 0.9,
    fontFamily: Typography.family.secondary.semibold,
  },
  workoutPhotoFrame: {
    width: "100%",
    aspectRatio: 4 / 5,
    overflow: "hidden",
    borderRadius: 16,
    backgroundColor: Colors.background.secondary,
    borderColor: Colors.cardBorder,
    borderWidth: 1,
    position: "relative",
  },
  workoutPhotoImage: {
    width: "100%",
    height: "100%",
  },
  workoutPhotoGradient: {
    ...StyleSheet.absoluteFill,
  },
  workoutPhotoOverlay: {
    position: "absolute",
    left: 14,
    right: 14,
    bottom: 14,
    zIndex: 2,
  },
  workoutPhotoOverlayTitle: {
    color: "#FFFFFF",
    fontSize: 15,
    lineHeight: 20,
    letterSpacing: -0.3,
    fontFamily: Typography.family.primary.bold,
    textShadowColor: "rgba(0,0,0,0.4)",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  workoutPhotoOverlaySubtitle: {
    color: "rgba(255,255,255,0.72)",
    fontSize: 10,
    marginTop: 2,
    fontFamily: Typography.family.secondary.regular,
  },
  sessionLogHeaderContainer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 24,
    paddingTop: 20,
    paddingBottom: 24,
  },
  sessionLogTitle: {
    fontFamily: Typography.family.primary.semibold,
    fontSize: 10,
    letterSpacing: 1,
    color: Colors.icon,
  },
  titleUnderline: {
    height: 1.5,
    flex: 1,
  },
  exerciseItemContainer: {
    paddingHorizontal: 24,
  },
  exerciseSeparator: {
    height: 24,
  },
  listFooter: {
    justifyContent: "flex-end",
  },

  // Dropdown
  dropdownOptionsContainer: {
    backgroundColor: Colors.input,
    borderRadius: Border.radius.md,
    borderWidth: 1,
    borderColor: Colors.inputBorder,
    padding: 3,
    zIndex: 101,
  },
  dropdownOptionContainer: {
    flexDirection: "row",
    alignItems: "center",
    padding: 8,
    gap: 10,
  },
  dropdownOptionText: {
    fontSize: 12,
    color: Colors.gray,
    letterSpacing: 0.6,
  },

  // Notes
  notesOuterContainer: {
    paddingHorizontal: 24,
    paddingTop: 24,
  },
  notesContainer: {
    gap: 5,
    borderRadius: Border.radius.md,
    backgroundColor: Colors.background.secondary,
    padding: 16,
    borderColor: Colors.cardBorder,
    borderWidth: 1,
  },
  notesHeaderContainer: {
    flexDirection: "row",
    gap: 8,
    alignItems: "center",
  },
  notesTitle: {
    fontSize: 12,
    fontFamily: Typography.family.primary.semibold,
    letterSpacing: 0.6,
    color: Colors.icon,
  },
  notesText: {
    fontSize: 14,
    color: Colors.gray,
    lineHeight: 22.8,
  },

  centerState: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  messageContainer: {
    paddingTop: 24,
  },

  postActionContainer: {
    paddingHorizontal: 24,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: Colors.cardBorder,
    marginTop: 24,
  },
});
