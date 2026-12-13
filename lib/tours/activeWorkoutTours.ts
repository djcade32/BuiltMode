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
    description: "Review your planned numbers and update them as needed. In a superset, the header shows your round. Use Add Round in this current exercise card to add one set to every exercise in it.",
    spotlightPadding: 6,
  },
  {
    id: "complete-set",
    targetId: T.completeSet,
    title: "Complete each set",
    description: "Tap after each set. Standalone exercises advance after their last set. Supersets go through A1, A2, and so on each round, then move on when every exercise is done. Rest between rounds as needed; no rest timer starts automatically.",
    spotlightPadding: 4,
  },
  {
    id: "all-exercises",
    targetId: T.allExercises,
    title: "Jump between exercises",
    description: "Tap any exercise to jump to it, including any superset member. Use the group's menu to separate exercises while keeping their sets and progress, or delete them all from the workout.",
    spotlightPadding: 4,
  },
  {
    id: "add-exercise",
    targetId: T.addExercise,
    title: "Add as you go",
    description: "Add an exercise mid-workout. To group exercises, choose Create Superset from an exercise's menu and select others already in this workout. All must be ungrouped, with no completed sets or attached duration timer. Unequal set counts require confirmation to fill missing sets.",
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
