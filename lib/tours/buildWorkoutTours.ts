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
  dragHandle: "build-drag-handle",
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
    description: "Rename the workout, add a workout note, or save it as a template to reuse later.",
    spotlightPadding: 4,
  },
];

export const buildWorkoutExerciseSteps: TourStep[] = [
  {
    id: "exercise-sets",
    targetId: T.exerciseSets,
    title: "Log your sets",
    description: "Enter your numbers. Each new set copies the set above it, so you only change what's different.",
    spotlightPadding: 6,
  },
  {
    id: "add-set",
    targetId: T.addSet,
    title: "Add another set",
    description: "The label changes to rounds or attempts depending on the exercise.",
    spotlightPadding: 4,
  },
  {
    id: "exercise-menu",
    targetId: T.exerciseMenu,
    title: "Exercise options",
    description: "Add form cues as a note, change the metric or unit, or delete the exercise.",
    spotlightPadding: 6,
  },
  {
    id: "drag-handle",
    targetId: T.dragHandle,
    title: "Reorder exercises",
    description: "Press and hold here, then drag to move the exercise.",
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
