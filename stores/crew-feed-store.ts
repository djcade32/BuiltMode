import { create } from "zustand";

type State = {
  /** The crew whose posts the Feed shows, or null for everyone. */
  selectedCrewId: string | null;
  selectCrew: (crewId: string | null) => void;
};

/**
 * Which crew the Feed is filtered to. Kept in memory only, so the choice survives
 * switching tabs but goes back to "All" when the app restarts.
 */
export const useCrewFeedStore = create<State>()((set) => ({
  selectedCrewId: null,
  selectCrew: (crewId) => set({ selectedCrewId: crewId }),
}));
