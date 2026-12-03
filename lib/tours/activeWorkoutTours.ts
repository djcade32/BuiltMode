import { TourStep } from "@wrack/react-native-tour-guide";

// Ids passed to <TourTarget id={...}> on the Active Workout screen and CurrentWorkoutCard.
export const ACTIVE_WORKOUT_TOUR_TARGETS = {
  timer: "active-timer",
  headerMenu: "active-header-menu",
  currentSets: "active-current-sets",
  completeSet: "active-complete-set",
  allExercises: "active-all-exercises",
  addExercise: "active-add-exercise",
  completeWorkout: "active-complete-workout",
} as const;

const T = ACTIVE_WORKOUT_TOUR_TARGETS;

export const activeWorkoutSteps: TourStep[] = [
  {
    id: "timer",
    targetId: T.timer,
    title: "Your workout clock",
    description: "It keeps running even if you leave the app, and shows on your Lock Screen.",
    spotlightPadding: 4,
  },
  {
    id: "header-menu",
    targetId: T.headerMenu,
    title: "Workout options",
    description: "Pause the clock, add a workout note, or exit. Exiting discards this workout.",
    spotlightPadding: 4,
  },
  {
    id: "current-sets",
    targetId: T.currentSets,
    title: "Today's sets",
    description: "Your planned numbers are filled in. Change them if today's numbers are different.",
    spotlightPadding: 6,
  },
  {
    id: "complete-set",
    targetId: T.completeSet,
    title: "Complete each set",
    description: "Tap after each set. After the last set, you move on to the next exercise automatically.",
    spotlightPadding: 4,
  },
  {
    id: "all-exercises",
    targetId: T.allExercises,
    title: "Jump between exercises",
    description: "Tap any exercise to jump to it, so you can work in whatever order the gym allows.",
    spotlightPadding: 4,
  },
  {
    id: "add-exercise",
    targetId: T.addExercise,
    title: "Add as you go",
    description: "Add an exercise mid-workout.",
    spotlightPadding: 8,
  },
  {
    id: "complete-workout",
    targetId: T.completeWorkout,
    title: "Finish strong",
    description: "Unlocks when every exercise is done. Tap it to log your session.",
    spotlightPadding: 4,
  },
];
