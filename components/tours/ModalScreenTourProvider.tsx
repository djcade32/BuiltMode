import { TourGuideOverlay, TourGuideProvider } from "@wrack/react-native-tour-guide";
import { ReactNode } from "react";

/**
 * Gives a native full-screen modal screen its own tour overlay.
 *
 * The app-wide overlay in app/_layout.tsx is presented from the root screen, which
 * can't present a second screen over a native modal that is already showing. An overlay
 * mounted inside the modal screen is presented from that screen instead.
 */
const ModalScreenTourProvider = ({ children }: { children: ReactNode }) => (
  <TourGuideProvider>
    {children}
    <TourGuideOverlay />
  </TourGuideProvider>
);

export default ModalScreenTourProvider;
