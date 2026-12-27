import { TourStep } from "@wrack/react-native-tour-guide";

// Ids passed to <TourTarget id={...}> on the Templates screen.
export const TEMPLATE_TOUR_TARGETS = {
  menu: "templates-menu",
} as const;

// Its own tour so people who already finished the Log tour still learn about template days.
export const templateDaysSteps: TourStep[] = [
  {
    id: "template-days",
    targetId: TEMPLATE_TOUR_TARGETS.menu,
    title: "Set your training days",
    description: "Open this menu and choose Set Days. On those days, Home will have this workout ready to start.",
    spotlightPadding: 6,
  },
];
