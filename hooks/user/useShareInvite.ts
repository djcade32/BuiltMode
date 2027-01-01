import { trackEvent } from "@/lib/analytics";
import { buildInvitationUrl } from "@/lib/utils/appLinks";
import { useUserStore } from "@/stores/user-store";
import { useRef, useState } from "react";
import { Alert, findNodeHandle, Platform, Share, View } from "react-native";

type ShareInviteOptions = {
  /** Where the invite was shared from, recorded with the anonymous analytics event. */
  source: "profile" | "onboarding";
  /** Text shown above the invite link. */
  message: string;
  dialogTitle: string;
  errorTitle: string;
};

/** Opens the share sheet with the signed-in user's friend invite link. */
export function useShareInvite({ source, message, dialogTitle, errorTitle }: ShareInviteOptions) {
  const invitationUrl = buildInvitationUrl(useUserStore().user?.uid);
  // iPad opens the share sheet next to this button.
  const shareButtonRef = useRef<View>(null);
  const sharing = useRef(false);
  const [isSharing, setIsSharing] = useState(false);

  /** Returns true if the invite was shared. Android can't tell us if the user cancelled. */
  const shareInvite = async (): Promise<boolean> => {
    if (!invitationUrl || sharing.current) return false;
    sharing.current = true;
    setIsSharing(true);
    try {
      const anchor = Platform.OS === "ios" ? findNodeHandle(shareButtonRef.current) : null;
      const result = await Share.share(
        { message: `${message}\n${invitationUrl}` },
        { dialogTitle, ...(anchor ? { anchor } : {}) },
      );
      if (result.action !== Share.sharedAction) return false;
      trackEvent("invite_shared", { source });
      return true;
    } catch {
      Alert.alert(errorTitle, "We couldn’t open sharing. Please try again.");
      return false;
    } finally {
      sharing.current = false;
      setIsSharing(false);
    }
  };

  return { shareInvite, shareButtonRef, isSharing, canShare: !!invitationUrl };
}
