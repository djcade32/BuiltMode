import { TourStep } from "@wrack/react-native-tour-guide";

// Ids passed to <TourTarget id={...}> on the Log screen.
export const LOG_TOUR_TARGETS = {
  quickStart: "log-quick-start",
  templates: "log-templates",
  history: "log-history",
  viewAllHistory: "log-view-all-history",
} as const;

const T = LOG_TOUR_TARGETS;

export const logShortcutsSteps: TourStep[] = [
  {
    id: "quick-start",
    targetId: T.quickStart,
    title: "Repeat your last workout",
    description: "Tap REPEAT to load your last session and go straight to the start screen.",
    spotlightPadding: 6,
  },
  {
    id: "templates",
    targetId: T.templates,
    title: "Your templates",
    description:
      "Tap a template to load it into the builder and adjust it before you start. Save new templates from the ⋯ menu while building, and use VIEW ALL to choose which days Home offers them.",
    spotlightPadding: 6,
  },
  {
    id: "history",
    targetId: T.history,
    title: "Recent workouts",
    description: "Tap any workout to see every set you logged.",
    spotlightPadding: 6,
  },
  {
    id: "view-all-history",
    targetId: T.viewAllHistory,
    title: "Your full history",
    description: "Browse every workout you've logged and jump straight to any month.",
    spotlightPadding: 4,
  },
];
