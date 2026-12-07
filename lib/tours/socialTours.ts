import { TourStep } from "@wrack/react-native-tour-guide";

// Ids passed to <TourTarget id={...}> on the Feed and Friends screens.
export const SOCIAL_TOUR_TARGETS = {
  friendsButton: "feed-friends-button",
  addFriendsButton: "friends-add-button",
} as const;

export const feedIntroSteps: TourStep[] = [
  {
    id: "friends-button",
    targetId: SOCIAL_TOUR_TARGETS.friendsButton,
    title: "Your training circle",
    description: "See your friends and friend requests here. A badge shows when someone wants to connect.",
    spotlightPadding: 4,
  },
];

export const friendsIntroSteps: TourStep[] = [
  {
    id: "add-friends-button",
    targetId: SOCIAL_TOUR_TARGETS.addFriendsButton,
    title: "Add friends",
    description: "Search by exact username, or share your invite link from the Profile tab.",
    spotlightPadding: 4,
  },
];
