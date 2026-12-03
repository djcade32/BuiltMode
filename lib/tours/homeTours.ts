import { TourStep } from "@wrack/react-native-tour-guide";

// Ids passed to <TourTarget id={...}> on the Home screen.
export const HOME_TOUR_TARGETS = {
  weekStreak: "home-week-streak",
  trainingTarget: "home-training-target",
  modeScore: "home-mode-score",
  logWorkout: "home-log-workout",
  workoutActivity: "home-workout-activity",
  friendActivity: "home-friend-activity",
} as const;

const T = HOME_TOUR_TARGETS;

// During a practice week the streak header shows the official start instead, and Mode Score is hidden.
export const getHomeSteps = (isPracticeWeek: boolean): TourStep[] => {
  const steps: TourStep[] = [
    isPracticeWeek
      ? {
          id: "week-streak",
          targetId: T.weekStreak,
          title: "Practice week",
          description:
            "Your first official week starts Monday at 4:00 AM. Until then, workouts don't count toward your streak, so use this time to set up your routines.",
          spotlightPadding: 4,
        }
      : {
          id: "week-streak",
          targetId: T.weekStreak,
          title: "Your week streak",
          description:
            "The number of weeks in a row you've hit your training target. Weeks reset Monday at 4:00 AM in your home timezone.",
          spotlightPadding: 4,
        },
    {
      id: "training-target",
      targetId: T.trainingTarget,
      title: "This week's target",
      description: "Train on this many days each week to keep your streak alive. You can change it in Settings.",
      spotlightPadding: 4,
    },
  ];

  if (!isPracticeWeek) {
    steps.push({
      id: "mode-score",
      targetId: T.modeScore,
      title: "Your Mode Score",
      description: "One number for your consistency, built from your week streak and how often you hit your target.",
      spotlightPadding: 4,
    });
  }

  steps.push(
    {
      id: "log-workout",
      targetId: T.logWorkout,
      title: "Start a workout",
      description: "Jumps straight to the Log tab to build or repeat a session.",
      spotlightPadding: 4,
    },
    {
      id: "workout-activity",
      targetId: T.workoutActivity,
      title: "Your last 4 weeks",
      description: "See which days you trained at a glance.",
      spotlightPadding: 4,
    },
    {
      id: "friend-activity",
      targetId: T.friendActivity,
      title: "Train together",
      description: "See what your friends are doing, and tap VIEW FEED for everything.",
      spotlightPadding: 4,
    },
  );

  return steps;
};
