import { TourStep } from "@wrack/react-native-tour-guide";

// Ids passed to <TourTarget id={...}> on the Workout Complete screen.
export const WORKOUT_COMPLETE_TOUR_TARGETS = {
  score: "complete-score",
  weekProgress: "complete-week-progress",
  photo: "complete-photo",
  shareWorkout: "complete-share-workout",
  shareToFeed: "complete-share-to-feed",
} as const;

const T = WORKOUT_COMPLETE_TOUR_TARGETS;

// The screen shows different sections during a practice week, so the first two steps change with it.
export const getWorkoutCompleteSteps = (isPracticeWeek: boolean): TourStep[] => [
  isPracticeWeek
    ? {
        id: "score",
        targetId: T.score,
        title: "Practice week",
        description:
          "This week is for getting comfortable with the app. Official tracking, including your Mode Score, starts soon.",
        spotlightPadding: 4,
      }
    : {
        id: "score",
        targetId: T.score,
        title: "Your Mode Score",
        description: "It goes up when you keep your week streak going and hit your weekly target.",
        spotlightPadding: 4,
      },
  isPracticeWeek
    ? {
        id: "week-progress",
        targetId: T.weekProgress,
        title: "Preparation",
        description: "See how your practice days are going before official tracking starts.",
        spotlightPadding: 4,
      }
    : {
        id: "week-progress",
        targetId: T.weekProgress,
        title: "This week",
        description:
          "See how many days you've trained against your weekly target. You can change the target in Settings.",
        spotlightPadding: 4,
      },
  {
    id: "photo",
    targetId: T.photo,
    title: "Add a photo",
    description: "Take a post-workout photo to include when you share your workout.",
    spotlightPadding: 4,
  },
  {
    id: "share-workout",
    targetId: T.shareWorkout,
    title: "Share anywhere",
    description: "Send a summary of your workout by text or any other app.",
    spotlightPadding: 4,
  },
  {
    id: "share-to-feed",
    targetId: T.shareToFeed,
    title: "Post to your feed",
    description: "Friends see it in their feed and can give you respect.",
    spotlightPadding: 4,
  },
];
