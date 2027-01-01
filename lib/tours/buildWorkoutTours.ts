import { TourStep } from "@wrack/react-native-tour-guide";

// Ids passed to <TourTarget id={...}> on the Log and Build Workout screens.
export const BUILD_TOUR_TARGETS = {
  buildWorkoutButton: "log-build-workout-button",
  workoutType: "build-workout-type",
  addExercise: "build-add-exercise",
  startEmpty: "build-start-empty",
  headerMenu: "build-header-menu",
  exerciseSets: "build-exercise-sets",
  addSet: "build-add-set",
  exerciseMenu: "build-exercise-menu",
  completeBuild: "build-complete-build",
} as const;

const T = BUILD_TOUR_TARGETS;

export const logBuildEntrySteps: TourStep[] = [
  {
    id: "build-workout-button",
    targetId: T.buildWorkoutButton,
    title: "Build your first workout",
    description: "Start here. Build your session exercise by exercise, then start it.",
    spotlightPadding: 6,
  },
];

export const buildWorkoutEmptySteps: TourStep[] = [
  {
    id: "workout-type",
    targetId: T.workoutType,
    title: "Choose a workout type",
    description: "Pick the kind of session you're doing. It's used to label your workout.",
    spotlightPadding: 6,
  },
  {
    id: "add-exercise",
    targetId: T.addExercise,
    title: "Add exercises",
    description: "Pick one or more from the list, or create your own if it isn't listed.",
    spotlightPadding: 4,
  },
  {
    id: "start-empty",
    targetId: T.startEmpty,
    title: "Short on time?",
    description: "Start right away and add exercises as you go.",
    spotlightPadding: 4,
  },
  {
    id: "header-menu",
    targetId: T.headerMenu,
    title: "More options",
    description: "Rename the workout, add a workout note, reorder exercises, or save it as a template to reuse later.",
    spotlightPadding: 4,
  },
];

export const buildWorkoutExerciseSteps: TourStep[] = [
  {
    id: "exercise-sets",
    targetId: T.exerciseSets,
    title: "Log your sets",
    description: "Enter your planned numbers. In a superset, one set of each exercise makes a round. Check any blank sets added when grouping exercises.",
    spotlightPadding: 6,
  },
  {
    id: "add-set",
    targetId: T.addSet,
    title: "Add sets or rounds",
    description: "The label changes with the exercise. For a superset, Add Round adds one set to every exercise so they stay matched.",
    spotlightPadding: 4,
  },
  {
    id: "exercise-menu",
    targetId: T.exerciseMenu,
    title: "Exercise options",
    description: "Set a rep range to aim for, such as 8–12, add notes, change metrics or units, or delete an exercise. Choose Create Superset to group two or more ungrouped exercises already in this workout. Add any new exercise before grouping. If set counts differ, you'll be asked whether to fill the missing sets.",
    spotlightPadding: 6,
  },
  {
    id: "reorder-exercises",
    targetId: T.headerMenu,
    title: "Reorder exercises",
    description: "Open this menu and choose Reorder Exercises. Drag the names into place, then tap Done to apply. Supersets move together.",
    spotlightPadding: 6,
  },
  {
    id: "complete-build",
    targetId: T.completeBuild,
    title: "Ready to go",
    description: "When you're happy with the plan, review it and start your workout.",
    spotlightPadding: 4,
  },
];
